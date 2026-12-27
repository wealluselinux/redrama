package com.redrama.app.ui

import android.content.Intent
import androidx.annotation.OptIn
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.pager.VerticalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.VideoLibrary
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import com.redrama.app.data.EpisodeDto
import com.redrama.app.data.ReDramaRepository
import com.redrama.app.data.formatDurationShort
import com.redrama.app.data.formatViewsCompact
import com.redrama.app.theme.VibrantCoralAccent
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@kotlin.OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FeedPlayerScreen(
    repository: ReDramaRepository,
    seriesSlug: String? = null,
    initialEpisodeNumber: Int = 1,
    onBack: (() -> Unit)? = null,
    onOpenSeries: (String) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val baseUrl by repository.prefs.baseApiUrlFlow.collectAsState(initial = "")

    var items by remember { mutableStateOf<List<EpisodeDto>>(emptyList()) }
    var isLoading by remember { mutableStateOf(true) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    var sheetEpisodes by remember { mutableStateOf<List<EpisodeDto>>(emptyList()) }
    var sheetSeriesTitle by remember { mutableStateOf("") }
    var showEpisodesSheet by remember { mutableStateOf(false) }

    LaunchedEffect(baseUrl, seriesSlug) {
        if (baseUrl.isBlank()) return@LaunchedEffect
        isLoading = true
        errorMsg = null
        runCatching {
            val res = repository.api().getFeed(seriesSlug = seriesSlug)
            items = res.items
        }.onFailure { err ->
            errorMsg = err.localizedMessage ?: "Failed to load feed"
        }
        isLoading = false
    }

    if (isLoading) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color(0xFF0A0A0E)),
            contentAlignment = Alignment.Center,
        ) {
            CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
        }
        return
    }

    if (errorMsg != null || items.isEmpty()) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.surface)
                .padding(24.dp),
            contentAlignment = Alignment.Center,
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = errorMsg ?: "No episodes available",
                    style = MaterialTheme.typography.titleMedium,
                )
                if (onBack != null) {
                    FilledTonalButton(onClick = onBack) { Text("Go back") }
                }
            }
        }
        return
    }

    val startPage = remember(items, initialEpisodeNumber) {
        items.indexOfFirst { it.episodeNumber == initialEpisodeNumber }.coerceAtLeast(0)
    }
    val pagerState = rememberPagerState(initialPage = startPage, pageCount = { items.size })

    // Shared active ExoPlayer + preloader ExoPlayer for instant vertical swiping
    val activePlayer = remember {
        ExoPlayer.Builder(context).build().apply {
            repeatMode = Player.REPEAT_MODE_OFF
        }
    }
    val preloadPlayer = remember {
        ExoPlayer.Builder(context).build().apply {
            playWhenReady = false
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            activePlayer.release()
            preloadPlayer.release()
        }
    }

    var isPausedByUser by remember { mutableStateOf(false) }
    var countdownSeconds by remember { mutableIntStateOf(0) }
    var playbackPosMs by remember { mutableLongStateOf(0L) }
    var playbackDurationMs by remember { mutableLongStateOf(1L) }

    val currentItem = items[pagerState.currentPage]

    // Switch media whenever settled page changes + preload next episode
    LaunchedEffect(pagerState.currentPage, baseUrl) {
        countdownSeconds = 0
        isPausedByUser = false
        val currentUrl = repository.resolveMediaUrl(baseUrl, currentItem.videoUrl)
        activePlayer.setMediaItem(MediaItem.fromUri(currentUrl))
        activePlayer.prepare()

        // Resume saved position if matching this episode
        val saved = repository.prefs.getLocalProgress(currentItem.seriesId)
        if (saved != null && saved.first == currentItem.id && saved.second > 2L) {
            activePlayer.seekTo(saved.second * 1000L)
        }
        activePlayer.playWhenReady = true

        // Preload next episode
        val nextItem = items.getOrNull(pagerState.currentPage + 1)
        if (nextItem != null) {
            val nextUrl = repository.resolveMediaUrl(baseUrl, nextItem.videoUrl)
            preloadPlayer.setMediaItem(MediaItem.fromUri(nextUrl))
            preloadPlayer.prepare()
            preloadPlayer.playWhenReady = false
        }

        // Record view
        launch { runCatching { repository.api().recordView(currentItem.id) } }
    }

    // Track playback position & auto-save progress + cliffhanger auto-advance
    LaunchedEffect(pagerState.currentPage) {
        var ticks = 0
        while (true) {
            delay(500)
            playbackPosMs = activePlayer.currentPosition.coerceAtLeast(0L)
            playbackDurationMs = activePlayer.duration.coerceAtLeast(1L)

            if (activePlayer.playbackState == Player.STATE_ENDED && countdownSeconds == 0) {
                if (pagerState.currentPage + 1 < items.size) {
                    countdownSeconds = 3
                    while (countdownSeconds > 0) {
                        delay(1000)
                        countdownSeconds -= 1
                        if (countdownSeconds == 0) {
                            pagerState.animateScrollToPage(pagerState.currentPage + 1)
                        }
                    }
                } else {
                    activePlayer.seekTo(0L)
                    activePlayer.playWhenReady = true
                }
            }

            ticks += 1
            if (ticks % 8 == 0 && activePlayer.isPlaying) {
                repository.saveWatchProgress(
                    seriesId = currentItem.seriesId,
                    episodeId = currentItem.id,
                    positionSec = playbackPosMs / 1000L,
                )
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF0A0A0E)),
    ) {
        VerticalPager(
            state = pagerState,
            modifier = Modifier.fillMaxSize(),
            beyondViewportPageCount = 1,
        ) { page ->
            val episode = items[page]
            val isCurrentPage = page == pagerState.currentPage
            var showHeartBurst by remember { mutableStateOf(false) }

            val heartScale by animateFloatAsState(
                targetValue = if (showHeartBurst) 1.25f else 0f,
                animationSpec = spring(
                    dampingRatio = Spring.DampingRatioMediumBouncy,
                    stiffness = Spring.StiffnessMedium,
                ),
                label = "heartBurst",
            )

            LaunchedEffect(showHeartBurst) {
                if (showHeartBurst) {
                    delay(650)
                    showHeartBurst = false
                }
            }

            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .pointerInput(isCurrentPage, episode.id) {
                        detectTapGestures(
                            onTap = {
                                if (!isCurrentPage) return@detectTapGestures
                                if (activePlayer.isPlaying) {
                                    activePlayer.pause()
                                    isPausedByUser = true
                                } else {
                                    activePlayer.play()
                                    isPausedByUser = false
                                }
                            },
                            onDoubleTap = {
                                showHeartBurst = true
                                if (!episode.liked) {
                                    scope.launch {
                                        runCatching {
                                            val res = repository.api().toggleLike(episode.id)
                                            items = items.map {
                                                if (it.id == episode.id) {
                                                    it.copy(liked = res.liked, likeCount = res.likeCount)
                                                } else it
                                            }
                                        }
                                    }
                                }
                            },
                        )
                    },
            ) {
                if (isCurrentPage) {
                    ExoVideoSurface(player = activePlayer, modifier = Modifier.fillMaxSize())
                } else {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(Color(0xFF0F0F13)),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator(
                            color = MaterialTheme.colorScheme.primary.copy(alpha = 0.4f),
                            modifier = Modifier.size(32.dp),
                        )
                    }
                }

                // Bottom cinematic gradient
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(230.dp)
                        .align(Alignment.BottomCenter)
                        .background(
                            Brush.verticalGradient(
                                0f to Color.Transparent,
                                1f to Color(0xEB0A0A0E),
                            )
                        )
                )

                // Top Bar (Back + Episode Badge)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .align(Alignment.TopCenter)
                        .padding(top = 14.dp, start = 12.dp, end = 12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (onBack != null) {
                        IconButton(
                            onClick = onBack,
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(Color(0x991A1A22)),
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                contentDescription = "Back",
                                tint = Color.White,
                            )
                        }
                    } else {
                        Spacer(Modifier.width(4.dp))
                    }

                    Surface(
                        shape = CircleShape,
                        color = Color(0xCC1A1A22),
                    ) {
                        Text(
                            text = "Ep ${episode.episodeNumber}" +
                                if (episode.totalEpisodes > 0) " / ${episode.totalEpisodes}" else "",
                            style = MaterialTheme.typography.labelMedium,
                            color = Color.White,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                        )
                    }
                }

                // Center Pause Indicator
                AnimatedVisibility(
                    visible = isCurrentPage && isPausedByUser && countdownSeconds == 0,
                    enter = fadeIn(),
                    exit = fadeOut(),
                    modifier = Modifier.align(Alignment.Center),
                ) {
                    Surface(
                        shape = CircleShape,
                        color = Color(0xB80F0F13),
                        modifier = Modifier.size(72.dp),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = Icons.Filled.PlayArrow,
                                contentDescription = "Paused",
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(40.dp),
                            )
                        }
                    }
                }

                // Double-tap Heart Animation
                if (showHeartBurst) {
                    Icon(
                        imageVector = Icons.Filled.Favorite,
                        contentDescription = null,
                        tint = VibrantCoralAccent,
                        modifier = Modifier
                            .align(Alignment.Center)
                            .size(92.dp)
                            .scale(heartScale),
                    )
                }

                // Right-Side Floating M3 Action Rail
                Column(
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(end = 12.dp, bottom = 78.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    ReelActionPill(
                        icon = {
                            Icon(
                                imageVector = if (episode.liked) Icons.Filled.Favorite else Icons.Outlined.FavoriteBorder,
                                contentDescription = "Like",
                                tint = if (episode.liked) MaterialTheme.colorScheme.onPrimaryContainer else Color.White,
                            )
                        },
                        label = formatViewsCompact(episode.likeCount.toLong()),
                        active = episode.liked,
                        onClick = {
                            scope.launch {
                                runCatching {
                                    val res = repository.api().toggleLike(episode.id)
                                    items = items.map {
                                        if (it.id == episode.id) {
                                            it.copy(liked = res.liked, likeCount = res.likeCount)
                                        } else it
                                    }
                                }
                            }
                        },
                    )

                    ReelActionPill(
                        icon = {
                            Icon(
                                imageVector = if (episode.seriesBookmarked) Icons.Filled.Bookmark else Icons.Outlined.BookmarkBorder,
                                contentDescription = "Save",
                                tint = if (episode.seriesBookmarked) MaterialTheme.colorScheme.onPrimaryContainer else Color.White,
                            )
                        },
                        label = if (episode.seriesBookmarked) "Saved" else "Save",
                        active = episode.seriesBookmarked,
                        onClick = {
                            scope.launch {
                                runCatching {
                                    val res = repository.api().toggleBookmark(episode.seriesId)
                                    items = items.map {
                                        if (it.seriesId == episode.seriesId) {
                                            it.copy(seriesBookmarked = res.bookmarked)
                                        } else it
                                    }
                                }
                            }
                        },
                    )

                    ReelActionPill(
                        icon = {
                            Icon(
                                imageVector = Icons.Rounded.VideoLibrary,
                                contentDescription = "Episodes",
                                tint = Color.White,
                            )
                        },
                        label = "Eps",
                        active = false,
                        onClick = {
                            val slug = episode.seriesSlug ?: return@ReelActionPill
                            scope.launch {
                                runCatching {
                                    val detail = repository.api().getSeriesDetail(slug)
                                    sheetSeriesTitle = detail.series.title
                                    sheetEpisodes = detail.episodes
                                    showEpisodesSheet = true
                                }
                            }
                        },
                    )

                    ReelActionPill(
                        icon = {
                            Icon(
                                imageVector = Icons.Rounded.Share,
                                contentDescription = "Share",
                                tint = Color.White,
                            )
                        },
                        label = "Share",
                        active = false,
                        onClick = {
                            val slug = episode.seriesSlug ?: ""
                            val shareUrl = "$baseUrl/watch?series=$slug&ep=${episode.episodeNumber}"
                            val intent = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(
                                    Intent.EXTRA_TEXT,
                                    "Watch ${episode.seriesTitle ?: "ReDrama"} Episode ${episode.episodeNumber}: $shareUrl",
                                )
                            }
                            context.startActivity(Intent.createChooser(intent, "Share episode"))
                        },
                    )
                }

                // Bottom Overlay Info + Seek Bar
                Column(
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .fillMaxWidth()
                        .padding(start = 16.dp, end = 76.dp, bottom = 14.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        text = episode.seriesTitle ?: "ReDrama Original",
                        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.ExtraBold),
                        color = Color.White,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.clickable {
                            episode.seriesSlug?.let(onOpenSeries)
                        },
                    )
                    Text(
                        text = "Episode ${episode.episodeNumber} • ${episode.title}",
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.primary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (!episode.seriesDescription.isNullOrBlank()) {
                        Text(
                            text = episode.seriesDescription,
                            style = MaterialTheme.typography.bodyMedium,
                            color = Color.White.copy(alpha = 0.82f),
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }

                    if (isCurrentPage) {
                        var sliderPos by remember(playbackPosMs, playbackDurationMs) {
                            mutableFloatStateOf(
                                (playbackPosMs.toFloat() / playbackDurationMs.toFloat()).coerceIn(0f, 1f)
                            )
                        }
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Slider(
                                value = sliderPos,
                                onValueChange = { fraction ->
                                    sliderPos = fraction
                                    activePlayer.seekTo((fraction * playbackDurationMs).toLong())
                                },
                                colors = SliderDefaults.colors(
                                    thumbColor = MaterialTheme.colorScheme.primary,
                                    activeTrackColor = MaterialTheme.colorScheme.primary,
                                    inactiveTrackColor = Color.White.copy(alpha = 0.28f),
                                ),
                                modifier = Modifier.weight(1f),
                            )
                            Text(
                                text = "${formatDurationShort((playbackPosMs / 1000).toInt())} / ${formatDurationShort((playbackDurationMs / 1000).toInt())}",
                                style = MaterialTheme.typography.labelMedium,
                                color = Color.White,
                            )
                        }
                    }
                }

                // 3-Second Cliffhanger Auto-Advance Overlay
                if (isCurrentPage && countdownSeconds > 0 && pagerState.currentPage + 1 < items.size) {
                    val nextEp = items[pagerState.currentPage + 1]
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(Color(0xD90F0F13)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                            modifier = Modifier.padding(24.dp),
                        ) {
                            Surface(
                                shape = CircleShape,
                                color = MaterialTheme.colorScheme.primaryContainer,
                                modifier = Modifier.size(72.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Text(
                                        text = countdownSeconds.toString(),
                                        style = MaterialTheme.typography.displaySmall,
                                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                                    )
                                }
                            }
                            Text(
                                text = "Up next: Ep ${nextEp.episodeNumber} — ${nextEp.title}",
                                style = MaterialTheme.typography.titleMedium,
                                color = Color.White,
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                FilledTonalButton(
                                    onClick = {
                                        countdownSeconds = 0
                                        activePlayer.seekTo(0L)
                                        activePlayer.playWhenReady = true
                                    }
                                ) {
                                    Text("Replay")
                                }
                                Button(
                                    onClick = {
                                        countdownSeconds = 0
                                        scope.launch {
                                            pagerState.animateScrollToPage(pagerState.currentPage + 1)
                                        }
                                    }
                                ) {
                                    Text("Watch now")
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showEpisodesSheet) {
        ModalBottomSheet(
            onDismissRequest = { showEpisodesSheet = false },
            containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = sheetSeriesTitle,
                    style = MaterialTheme.typography.titleLarge,
                )
                LazyVerticalGrid(
                    columns = GridCells.Fixed(4),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    contentPadding = PaddingValues(bottom = 28.dp),
                    modifier = Modifier.height(260.dp),
                ) {
                    items(sheetEpisodes, key = { it.id }) { ep ->
                        val active = ep.id == currentItem.id
                        Surface(
                            shape = if (active) CircleShape else RoundedCornerShape(14.dp),
                            color = if (active) MaterialTheme.colorScheme.primary
                            else MaterialTheme.colorScheme.surfaceContainer,
                            modifier = Modifier
                                .height(48.dp)
                                .clickable {
                                    showEpisodesSheet = false
                                    val idx = items.indexOfFirst { it.id == ep.id }
                                    if (idx >= 0) {
                                        scope.launch { pagerState.animateScrollToPage(idx) }
                                    } else {
                                        ep.seriesSlug?.let(onOpenSeries)
                                    }
                                },
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text(
                                    text = "${ep.episodeNumber}",
                                    style = MaterialTheme.typography.titleMedium,
                                    color = if (active) MaterialTheme.colorScheme.onPrimary
                                    else MaterialTheme.colorScheme.onSurface,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(UnstableApi::class)
@Composable
private fun ExoVideoSurface(
    player: ExoPlayer,
    modifier: Modifier = Modifier,
) {
    AndroidView(
        factory = { ctx ->
            PlayerView(ctx).apply {
                useController = false
                resizeMode = AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                this.player = player
            }
        },
        update = { view ->
            if (view.player !== player) {
                view.player = player
            }
        },
        modifier = modifier,
    )
}

@Composable
private fun ReelActionPill(
    icon: @Composable () -> Unit,
    label: String,
    active: Boolean,
    onClick: () -> Unit,
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        IconButton(
            onClick = onClick,
            modifier = Modifier
                .size(48.dp)
                .clip(CircleShape)
                .background(
                    if (active) MaterialTheme.colorScheme.primaryContainer
                    else Color(0xCC1A1A22)
                ),
        ) {
            icon()
        }
        Text(
            text = label,
            style = MaterialTheme.typography.labelMedium,
            color = Color.White,
        )
    }
}
