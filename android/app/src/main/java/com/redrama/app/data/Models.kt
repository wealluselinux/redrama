package com.redrama.app.data

import com.google.gson.annotations.SerializedName

data class ProgressSnippetDto(
    @SerializedName("episode_id") val episodeId: Int,
    @SerializedName("episode_number") val episodeNumber: Int,
    @SerializedName("position_seconds") val positionSeconds: Double,
    @SerializedName("duration_seconds") val durationSeconds: Int? = 60,
)

data class SeriesDto(
    val id: Int,
    val slug: String,
    val title: String,
    val description: String,
    @SerializedName("cover_url") val coverUrl: String,
    val genre: String,
    val tags: List<String> = emptyList(),
    @SerializedName("is_featured") val isFeatured: Boolean = false,
    val views: Long = 0,
    @SerializedName("episode_count") val episodeCount: Int = 0,
    val bookmarked: Boolean = false,
    val progress: ProgressSnippetDto? = null,
)

data class EpisodeDto(
    val id: Int,
    @SerializedName("series_id") val seriesId: Int,
    @SerializedName("episode_number") val episodeNumber: Int,
    val title: String,
    @SerializedName("video_url") val videoUrl: String,
    @SerializedName("thumbnail_url") val thumbnailUrl: String? = null,
    @SerializedName("duration_seconds") val durationSeconds: Int = 60,
    val views: Long = 0,
    @SerializedName("like_count") val likeCount: Int = 0,
    val liked: Boolean = false,
    @SerializedName("series_slug") val seriesSlug: String? = null,
    @SerializedName("series_title") val seriesTitle: String? = null,
    @SerializedName("series_description") val seriesDescription: String? = null,
    @SerializedName("series_cover_url") val seriesCoverUrl: String? = null,
    @SerializedName("series_genre") val seriesGenre: String? = null,
    @SerializedName("total_episodes") val totalEpisodes: Int = 0,
    @SerializedName("series_bookmarked") val seriesBookmarked: Boolean = false,
)

data class SeriesListResponse(
    val series: List<SeriesDto> = emptyList(),
)

data class SeriesDetailResponse(
    val series: SeriesDto,
    val episodes: List<EpisodeDto> = emptyList(),
)

data class FeedResponse(
    val items: List<EpisodeDto> = emptyList(),
)

data class GenreDto(
    val name: String,
    val count: Int,
)

data class GenresResponse(
    val genres: List<GenreDto> = emptyList(),
)

data class ProgressRequest(
    @SerializedName("series_id") val seriesId: Int,
    @SerializedName("episode_id") val episodeId: Int,
    @SerializedName("position_seconds") val positionSeconds: Double,
)

data class LikeResponse(
    @SerializedName("episode_id") val episodeId: Int,
    val liked: Boolean,
    @SerializedName("like_count") val likeCount: Int,
)

data class BookmarkResponse(
    @SerializedName("series_id") val seriesId: Int,
    val bookmarked: Boolean,
)

data class AppVersionResponse(
    val appName: String = "ReDrama",
    val version: String = "1.0.0",
    val versionCode: Int = 1,
    val releaseDate: String = "",
    val minAndroid: String = "Android 8.0+",
    val sizeBytes: Long = 0,
    val sha256: String = "",
    val changelog: List<String> = emptyList(),
    val downloadFileName: String = "ReDrama-v1.0.0.apk",
    val downloadEndpoint: String = "/api/download/apk",
    val available: Boolean = false,
    val downloads: Long = 0,
)

data class HealthResponse(
    val status: String,
    val app: String? = null,
    val db: String? = null,
)

data class UserDto(
    val id: Int,
    val username: String,
    val email: String,
    val role: String = "user",
    val isOwner: Boolean = false,
)

data class AuthResponse(
    val user: UserDto,
    val token: String,
)

data class MeResponse(
    val user: UserDto,
)

data class LoginRequest(
    val identifier: String,
    val password: String,
)

data class RegisterRequest(
    val username: String,
    val email: String,
    val password: String,
    @SerializedName("access_code") val accessCode: String? = null,
)

data class CheckEmailRequest(
    val email: String,
)

data class CheckEmailResponse(
    val requiresAccessCode: Boolean = true,
    val isOwnerSetup: Boolean = false,
    val ownerExists: Boolean = false,
)
