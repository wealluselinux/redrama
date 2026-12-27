package com.redrama.app.data

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

interface ReDramaApi {
    @GET("api/health")
    suspend fun getHealth(): HealthResponse

    @POST("api/auth/check-email")
    suspend fun checkEmail(@Body body: CheckEmailRequest): CheckEmailResponse

    @POST("api/auth/register")
    suspend fun register(@Body body: RegisterRequest): AuthResponse

    @POST("api/auth/login")
    suspend fun login(@Body body: LoginRequest): AuthResponse

    @GET("api/auth/me")
    suspend fun getMe(): MeResponse

    @GET("api/genres")
    suspend fun getGenres(): GenresResponse

    @GET("api/series")
    suspend fun getSeries(
        @Query("genre") genre: String? = null,
        @Query("q") query: String? = null,
        @Query("featured") featured: Boolean? = null,
        @Query("bookmarked") bookmarked: Boolean? = null,
    ): SeriesListResponse

    @GET("api/series/{slug}")
    suspend fun getSeriesDetail(@Path("slug") slug: String): SeriesDetailResponse

    @GET("api/feed")
    suspend fun getFeed(
        @Query("series") seriesSlug: String? = null,
        @Query("limit") limit: Int = 30,
    ): FeedResponse

    @POST("api/episodes/{id}/view")
    suspend fun recordView(@Path("id") episodeId: Int): Map<String, Any>

    @POST("api/progress")
    suspend fun saveProgress(@Body body: ProgressRequest): Map<String, Any>

    @POST("api/likes/{episodeId}")
    suspend fun toggleLike(@Path("episodeId") episodeId: Int): LikeResponse

    @POST("api/bookmarks/{seriesId}")
    suspend fun toggleBookmark(@Path("seriesId") seriesId: Int): BookmarkResponse

    @GET("api/app/version")
    suspend fun getAppVersion(): AppVersionResponse
}
