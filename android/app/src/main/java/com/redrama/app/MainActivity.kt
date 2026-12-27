package com.redrama.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.PlayCircle
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.PlayCircleOutline
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import coil.Coil
import coil.ImageLoader
import coil.decode.SvgDecoder
import com.redrama.app.data.AuthSession
import com.redrama.app.data.PreferencesStore
import com.redrama.app.data.ReDramaRepository
import com.redrama.app.theme.ReDramaTheme
import com.redrama.app.ui.AuthGateScreen
import com.redrama.app.ui.FeedPlayerScreen
import com.redrama.app.ui.HomeScreen
import com.redrama.app.ui.SeriesDetailScreen
import com.redrama.app.ui.SettingsScreen
import retrofit2.HttpException

private data class BottomNavTab(
    val route: String,
    val label: String,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
)

private val bottomTabs = listOf(
    BottomNavTab("home", "Home", Icons.Filled.Home, Icons.Outlined.Home),
    BottomNavTab("feed", "For You", Icons.Filled.PlayCircle, Icons.Outlined.PlayCircleOutline),
    BottomNavTab("watchlist", "Saved", Icons.Filled.Bookmark, Icons.Outlined.BookmarkBorder),
    BottomNavTab("settings", "Settings", Icons.Filled.Settings, Icons.Outlined.Settings),
)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        Coil.setImageLoader(
            ImageLoader.Builder(this)
                .components { add(SvgDecoder.Factory()) }
                .crossfade(true)
                .build()
        )

        val repository = ReDramaRepository(PreferencesStore(applicationContext))

        setContent {
            val useDynamicColor by repository.prefs.useDynamicColorFlow.collectAsState(initial = false)
            ReDramaTheme(useDynamicColor = useDynamicColor) {
                ReDramaRoot(repository = repository)
            }
        }
    }
}

@Composable
private fun ReDramaRoot(repository: ReDramaRepository) {
    val session by repository.prefs.authSessionFlow.collectAsState(initial = null)
    var sessionChecked by remember { mutableStateOf(false) }

    // Validate stored JWT on app start; clear if expired/revoked (401)
    LaunchedEffect(Unit) {
        val token = repository.prefs.getAuthToken()
        if (token.isNotBlank()) {
            runCatching {
                val me = repository.api().getMe()
                repository.setSession(token, me.user)
            }.onFailure { err ->
                if (err is HttpException && err.code() == 401) {
                    repository.clearSession()
                }
            }
        }
        sessionChecked = true
    }

    if (!sessionChecked) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.surface),
            contentAlignment = Alignment.Center,
        ) {
            CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
        }
        return
    }

    if (session == null) {
        AuthGateScreen(
            repository = repository,
            onAuthenticated = { /* State updates automatically via authSessionFlow */ },
        )
    } else {
        ReDramaApp(repository = repository, session = session)
    }
}

@Composable
private fun ReDramaApp(
    repository: ReDramaRepository,
    session: AuthSession?,
) {
    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route

    val showBottomBar = remember(currentRoute) {
        currentRoute in setOf("home", "feed", "watchlist", "settings")
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.surface,
        bottomBar = {
            if (showBottomBar) {
                NavigationBar(
                    containerColor = MaterialTheme.colorScheme.surfaceContainer,
                ) {
                    bottomTabs.forEach { tab ->
                        val selected = currentRoute == tab.route
                        NavigationBarItem(
                            selected = selected,
                            onClick = {
                                navController.navigate(tab.route) {
                                    popUpTo(navController.graph.findStartDestination().id) {
                                        saveState = true
                                    }
                                    launchSingleTop = true
                                    restoreState = true
                                }
                            },
                            icon = {
                                Icon(
                                    imageVector = if (selected) tab.selectedIcon else tab.unselectedIcon,
                                    contentDescription = tab.label,
                                )
                            },
                            label = { Text(tab.label) },
                            colors = NavigationBarItemDefaults.colors(
                                indicatorColor = MaterialTheme.colorScheme.secondaryContainer,
                                selectedIconColor = MaterialTheme.colorScheme.onSecondaryContainer,
                                selectedTextColor = MaterialTheme.colorScheme.onSurface,
                                unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                                unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant,
                            ),
                        )
                    }
                }
            }
        },
    ) { innerPadding ->
        NavHost(
            navController = navController,
            startDestination = "home",
            modifier = Modifier.padding(innerPadding),
        ) {
            composable("home") {
                HomeScreen(
                    repository = repository,
                    watchlistOnly = false,
                    onOpenSeries = { slug -> navController.navigate("series/$slug") },
                    onWatchSeries = { slug, ep -> navController.navigate("watch/$slug/$ep") },
                )
            }
            composable("feed") {
                FeedPlayerScreen(
                    repository = repository,
                    onOpenSeries = { slug -> navController.navigate("series/$slug") },
                )
            }
            composable("watchlist") {
                HomeScreen(
                    repository = repository,
                    watchlistOnly = true,
                    onOpenSeries = { slug -> navController.navigate("series/$slug") },
                    onWatchSeries = { slug, ep -> navController.navigate("watch/$slug/$ep") },
                )
            }
            composable("settings") {
                SettingsScreen(
                    repository = repository,
                    session = session,
                    onSignedOut = { /* authSessionFlow clears and returns to AuthGateScreen */ },
                )
            }
            composable(
                route = "series/{slug}",
                arguments = listOf(navArgument("slug") { type = NavType.StringType }),
            ) { entry ->
                val slug = entry.arguments?.getString("slug") ?: return@composable
                SeriesDetailScreen(
                    repository = repository,
                    slug = slug,
                    onBack = { navController.popBackStack() },
                    onWatchEpisode = { sSlug, epNum ->
                        navController.navigate("watch/$sSlug/$epNum")
                    },
                )
            }
            composable(
                route = "watch/{slug}/{ep}",
                arguments = listOf(
                    navArgument("slug") { type = NavType.StringType },
                    navArgument("ep") { type = NavType.IntType },
                ),
            ) { entry ->
                val slug = entry.arguments?.getString("slug") ?: return@composable
                val ep = entry.arguments?.getInt("ep") ?: 1
                FeedPlayerScreen(
                    repository = repository,
                    seriesSlug = slug,
                    initialEpisodeNumber = ep,
                    onBack = { navController.popBackStack() },
                    onOpenSeries = { sSlug -> navController.navigate("series/$sSlug") },
                )
            }
        }
    }
}
