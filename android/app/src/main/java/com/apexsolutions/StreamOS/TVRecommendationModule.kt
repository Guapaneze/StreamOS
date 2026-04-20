package com.apexsolutions.StreamOS

import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Log
import androidx.core.content.FileProvider
import androidx.tvprovider.media.tv.Channel
import androidx.tvprovider.media.tv.ChannelLogoUtils
import androidx.tvprovider.media.tv.PreviewChannel
import androidx.tvprovider.media.tv.PreviewChannelHelper
import androidx.tvprovider.media.tv.PreviewProgram
import androidx.tvprovider.media.tv.TvContractCompat
import androidx.tvprovider.media.tv.WatchNextProgram
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.net.URL

class TVRecommendationModule(reactContext: ReactApplicationContext) : 
    ReactContextBaseJavaModule(reactContext) {

    companion object {
        private const val TAG = "TVRecommendation"
        private const val CHANNEL_ID_KEY = "streamos_channel_id"
    }

    override fun getName(): String = "TVRecommendation"

    /**
     * Create or update the app's home screen channel
     */
    @ReactMethod
    fun createOrUpdateChannel(channelName: String, channelDescription: String, promise: Promise) {
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val context = reactApplicationContext
                val existingChannelId = getStoredChannelId(context)
                
                val channelId = if (existingChannelId != -1L) {
                    // Update existing channel
                    updateChannel(context, existingChannelId, channelName, channelDescription)
                    existingChannelId
                } else {
                    // Create new channel
                    createChannel(context, channelName, channelDescription)
                }
                
                withContext(Dispatchers.Main) {
                    promise.resolve(channelId.toDouble())
                }
            } catch (e: Exception) {
                Log.e(TAG, "Error creating channel", e)
                withContext(Dispatchers.Main) {
                    promise.reject("ERROR", e.message)
                }
            }
        }
    }

    /**
     * Add programs to the home screen channel
     */
    @ReactMethod
    fun addProgramsToChannel(channelId: Double, programs: ReadableArray, promise: Promise) {
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val context = reactApplicationContext
                val channelIdLong = channelId.toLong()
                
                // Clear existing programs
                context.contentResolver.delete(
                    TvContractCompat.PreviewPrograms.CONTENT_URI,
                    "${TvContractCompat.PreviewPrograms.COLUMN_CHANNEL_ID} = ?",
                    arrayOf(channelIdLong.toString())
                )
                
                // Add new programs
                for (i in 0 until programs.size()) {
                    val program = programs.getMap(i) ?: continue
                    addProgramToChannel(context, channelIdLong, program)
                }
                
                withContext(Dispatchers.Main) {
                    promise.resolve(true)
                }
            } catch (e: Exception) {
                Log.e(TAG, "Error adding programs", e)
                withContext(Dispatchers.Main) {
                    promise.reject("ERROR", e.message)
                }
            }
        }
    }

    /**
     * Add item to Watch Next row (Continue Watching)
     */
    @ReactMethod
    fun addToWatchNext(item: ReadableMap, promise: Promise) {
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val context = reactApplicationContext
                
                val title = item.getString("title") ?: "Unknown"
                val id = item.getString("id") ?: ""
                val type = item.getString("type") ?: "movie"
                val imageUrl = item.getString("image")
                val progress = if (item.hasKey("progress")) item.getDouble("progress").toInt() else 0
                val duration = if (item.hasKey("duration")) item.getDouble("duration").toInt() else 0
                
                // Check if already in Watch Next
                val existingId = findWatchNextProgram(context, id)
                if (existingId != -1L) {
                    // Update existing entry
                    updateWatchNextProgram(context, existingId, progress, duration)
                } else {
                    // Create new Watch Next entry
                    createWatchNextProgram(context, id, title, type, imageUrl, progress, duration)
                }
                
                withContext(Dispatchers.Main) {
                    promise.resolve(true)
                }
            } catch (e: Exception) {
                Log.e(TAG, "Error adding to Watch Next", e)
                withContext(Dispatchers.Main) {
                    promise.reject("ERROR", e.message)
                }
            }
        }
    }

    /**
     * Remove item from Watch Next
     */
    @ReactMethod
    fun removeFromWatchNext(contentId: String, promise: Promise) {
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val context = reactApplicationContext
                val programId = findWatchNextProgram(context, contentId)
                
                if (programId != -1L) {
                    context.contentResolver.delete(
                        TvContractCompat.WatchNextPrograms.CONTENT_URI,
                        "${TvContractCompat.WatchNextPrograms._ID} = ?",
                        arrayOf(programId.toString())
                    )
                }
                
                withContext(Dispatchers.Main) {
                    promise.resolve(true)
                }
            } catch (e: Exception) {
                Log.e(TAG, "Error removing from Watch Next", e)
                withContext(Dispatchers.Main) {
                    promise.reject("ERROR", e.message)
                }
            }
        }
    }

    /**
     * Clear all Watch Next items for this app
     */
    @ReactMethod
    fun clearWatchNext(promise: Promise) {
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val context = reactApplicationContext
                context.contentResolver.delete(
                    TvContractCompat.WatchNextPrograms.CONTENT_URI,
                    null,
                    null
                )
                
                withContext(Dispatchers.Main) {
                    promise.resolve(true)
                }
            } catch (e: Exception) {
                Log.e(TAG, "Error clearing Watch Next", e)
                withContext(Dispatchers.Main) {
                    promise.reject("ERROR", e.message)
                }
            }
        }
    }

    // Helper functions
    
    private fun getStoredChannelId(context: Context): Long {
        val prefs = context.getSharedPreferences("tv_recommendations", Context.MODE_PRIVATE)
        return prefs.getLong(CHANNEL_ID_KEY, -1L)
    }
    
    private fun storeChannelId(context: Context, channelId: Long) {
        val prefs = context.getSharedPreferences("tv_recommendations", Context.MODE_PRIVATE)
        prefs.edit().putLong(CHANNEL_ID_KEY, channelId).apply()
    }
    
    private fun createChannel(context: Context, name: String, description: String): Long {
        val builder = Channel.Builder()
            .setType(TvContractCompat.Channels.TYPE_PREVIEW)
            .setDisplayName(name)
            .setDescription(description)
            .setAppLinkIntentUri(Uri.parse("streamos://home"))
        
        val channelUri = context.contentResolver.insert(
            TvContractCompat.Channels.CONTENT_URI,
            builder.build().toContentValues()
        )
        
        val channelId = ContentUris.parseId(channelUri!!)
        storeChannelId(context, channelId)
        
        // Request to make the channel visible on home screen
        TvContractCompat.requestChannelBrowsable(context, channelId)
        
        Log.d(TAG, "Created new channel with ID: $channelId")
        return channelId
    }
    
    private fun updateChannel(context: Context, channelId: Long, name: String, description: String) {
        val builder = Channel.Builder()
            .setDisplayName(name)
            .setDescription(description)
        
        context.contentResolver.update(
            TvContractCompat.buildChannelUri(channelId),
            builder.build().toContentValues(),
            null,
            null
        )
        
        Log.d(TAG, "Updated channel ID: $channelId")
    }
    
    private fun addProgramToChannel(context: Context, channelId: Long, program: ReadableMap) {
        val title = program.getString("title") ?: "Unknown"
        val id = program.getString("id") ?: ""
        val type = program.getString("type") ?: "movie"
        val imageUrl = program.getString("image")
        val description = program.getString("description") ?: ""
        val rating = if (program.hasKey("rating")) program.getDouble("rating") else 0.0
        
        val programType = when (type) {
            "movie" -> TvContractCompat.PreviewPrograms.TYPE_MOVIE
            "series" -> TvContractCompat.PreviewPrograms.TYPE_TV_SERIES
            "episode" -> TvContractCompat.PreviewPrograms.TYPE_TV_EPISODE
            "live" -> TvContractCompat.PreviewPrograms.TYPE_CHANNEL
            else -> TvContractCompat.PreviewPrograms.TYPE_MOVIE
        }
        
        val builder = PreviewProgram.Builder()
            .setChannelId(channelId)
            .setType(programType)
            .setTitle(title)
            .setDescription(description)
            .setIntentUri(Uri.parse("streamos://play/$type/$id"))
            .setInternalProviderId(id)
        
        if (rating > 0) {
            builder.setReviewRating(rating.toString())
            builder.setReviewRatingStyle(TvContractCompat.PreviewPrograms.REVIEW_RATING_STYLE_STARS)
        }
        
        // Set poster art if available
        if (!imageUrl.isNullOrEmpty()) {
            builder.setPosterArtUri(Uri.parse(imageUrl))
        }
        
        context.contentResolver.insert(
            TvContractCompat.PreviewPrograms.CONTENT_URI,
            builder.build().toContentValues()
        )
        
        Log.d(TAG, "Added program: $title to channel $channelId")
    }
    
    private fun findWatchNextProgram(context: Context, contentId: String): Long {
        val cursor = context.contentResolver.query(
            TvContractCompat.WatchNextPrograms.CONTENT_URI,
            arrayOf(TvContractCompat.WatchNextPrograms._ID),
            "${TvContractCompat.WatchNextPrograms.COLUMN_INTERNAL_PROVIDER_ID} = ?",
            arrayOf(contentId),
            null
        )
        
        cursor?.use {
            if (it.moveToFirst()) {
                return it.getLong(0)
            }
        }
        return -1L
    }
    
    private fun createWatchNextProgram(
        context: Context,
        id: String,
        title: String,
        type: String,
        imageUrl: String?,
        progress: Int,
        duration: Int
    ) {
        val programType = when (type) {
            "movie" -> TvContractCompat.WatchNextPrograms.TYPE_MOVIE
            "series", "episode" -> TvContractCompat.WatchNextPrograms.TYPE_TV_EPISODE
            else -> TvContractCompat.WatchNextPrograms.TYPE_MOVIE
        }
        
        val watchNextType = if (progress > 0) {
            TvContractCompat.WatchNextPrograms.WATCH_NEXT_TYPE_CONTINUE
        } else {
            TvContractCompat.WatchNextPrograms.WATCH_NEXT_TYPE_NEXT
        }
        
        val builder = WatchNextProgram.Builder()
            .setType(programType)
            .setWatchNextType(watchNextType)
            .setTitle(title)
            .setIntentUri(Uri.parse("streamos://play/$type/$id"))
            .setInternalProviderId(id)
            .setLastEngagementTimeUtcMillis(System.currentTimeMillis())
        
        if (progress > 0 && duration > 0) {
            builder.setLastPlaybackPositionMillis(progress)
            builder.setDurationMillis(duration)
        }
        
        if (!imageUrl.isNullOrEmpty()) {
            builder.setPosterArtUri(Uri.parse(imageUrl))
        }
        
        context.contentResolver.insert(
            TvContractCompat.WatchNextPrograms.CONTENT_URI,
            builder.build().toContentValues()
        )
        
        Log.d(TAG, "Added to Watch Next: $title")
    }
    
    private fun updateWatchNextProgram(context: Context, programId: Long, progress: Int, duration: Int) {
        val builder = WatchNextProgram.Builder()
            .setLastEngagementTimeUtcMillis(System.currentTimeMillis())
        
        if (progress > 0 && duration > 0) {
            builder.setLastPlaybackPositionMillis(progress)
            builder.setDurationMillis(duration)
        }
        
        context.contentResolver.update(
            TvContractCompat.buildWatchNextProgramUri(programId),
            builder.build().toContentValues(),
            null,
            null
        )
        
        Log.d(TAG, "Updated Watch Next program: $programId")
    }

    /**
     * Install an APK file using FileProvider and ACTION_VIEW intent.
     * filePath should be an absolute path to a .apk file in the app's cache dir.
     */
    @ReactMethod
    fun installApk(filePath: String, promise: Promise) {
        try {
            val file = File(filePath)
            if (!file.exists()) {
                promise.reject("FILE_NOT_FOUND", "APK file not found: $filePath")
                return
            }
            val uri: Uri = FileProvider.getUriForFile(
                reactApplicationContext,
                "${reactApplicationContext.packageName}.provider",
                file
            )
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION
            }
            reactApplicationContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to install APK", e)
            promise.reject("INSTALL_ERROR", e.message)
        }
    }
}
