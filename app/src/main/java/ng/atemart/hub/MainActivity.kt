package ng.atemart.hub

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.pm.PackageManager
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.util.Log
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.DownloadListener
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ProgressBar
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import android.webkit.CookieManager

class MainActivity : ComponentActivity() {
    private lateinit var webView: WebView
    private lateinit var loadingBar: ProgressBar
    private var fileCallback: ValueCallback<Array<Uri>>? = null

    private var currentLauncherAlias: String? = null

    private inner class LauncherBridge {
        // The website calls this from a background thread, so everything is moved to the main thread first.
        @JavascriptInterface
        fun setSeasonalIcon(eventId: String?) {
            val id = eventId.orEmpty()
            runOnUiThread {
                if (!::webView.isInitialized) return@runOnUiThread
                val current = webView.url?.let(Uri::parse) ?: return@runOnUiThread
                if (current.scheme != "https" || current.host != SITE_HOST) return@runOnUiThread
                setLauncherAlias(ICON_BY_EVENT[id] ?: DEFAULT_ALIAS)
            }
        }
    }


    private val filePicker = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = fileCallback
        fileCallback = null
        if (callback != null) {
            val data = result.data
            val uris = if (result.resultCode == RESULT_OK && data != null) {
                WebChromeClient.FileChooserParams.parseResult(result.resultCode, data)
            } else null
            callback.onReceiveValue(uris)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        SeasonalIconSync.schedule(this)
        window.statusBarColor = Color.rgb(6, 75, 41)
        window.navigationBarColor = Color.rgb(6, 75, 41)

        val frame = FrameLayout(this)
        frame.setBackgroundColor(Color.rgb(251, 250, 246))

        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.rgb(251, 250, 246))
            settings.javaScriptEnabled = true
            addJavascriptInterface(LauncherBridge(), "AtemartLauncher")
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.loadsImagesAutomatically = true
            settings.javaScriptCanOpenWindowsAutomatically = true
            settings.setSupportMultipleWindows(false)
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.allowFileAccess = false
            settings.allowContentAccess = true
            settings.userAgentString = settings.userAgentString + " AtemartAndroid/1.0"
            CookieManager.getInstance().setAcceptCookie(true)
            CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest
                ): Boolean {
                    val uri = request.url
                    val host = uri.host.orEmpty()
                    if (uri.scheme == "https" &&
                        (host == SITE_HOST || host.endsWith(".github.io"))
                    ) return false

                    if (uri.scheme == "http" || uri.scheme == "https" ||
                        uri.scheme == "mailto" || uri.scheme == "tel"
                    ) {
                        openExternal(uri)
                        return true
                    }
                    return true
                }

                override fun onPageStarted(view: WebView?, url: String?, favicon: android.graphics.Bitmap?) {
                    loadingBar.visibility = View.VISIBLE
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    loadingBar.visibility = View.GONE
                }

                override fun onReceivedError(
                    view: WebView,
                    request: WebResourceRequest,
                    error: WebResourceError
                ) {
                    if (request.isForMainFrame) showOfflinePage()
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onProgressChanged(view: WebView?, newProgress: Int) {
                    loadingBar.progress = newProgress
                    loadingBar.visibility = if (newProgress >= 100) View.GONE else View.VISIBLE
                }

                override fun onShowFileChooser(
                    webView: WebView?,
                    callback: ValueCallback<Array<Uri>>?,
                    params: FileChooserParams?
                ): Boolean {
                    fileCallback?.onReceiveValue(null)
                    fileCallback = callback
                    return try {
                        val intent = params?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                            type = "*/*"
                            addCategory(Intent.CATEGORY_OPENABLE)
                        }
                        filePicker.launch(intent)
                        true
                    } catch (_: ActivityNotFoundException) {
                        fileCallback = null
                        Toast.makeText(this@MainActivity, "No file picker is available.", Toast.LENGTH_SHORT).show()
                        false
                    }
                }
            }
            setDownloadListener(DownloadListener { url, _, contentDisposition, mimeType, _ ->
                val uri = Uri.parse(url)
                openExternal(uri)
            })
        }

        loadingBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            isIndeterminate = false
            max = 100
            progress = 0
            progressTintList = android.content.res.ColorStateList.valueOf(Color.rgb(255, 121, 0))
            progressBackgroundTintList = android.content.res.ColorStateList.valueOf(Color.TRANSPARENT)
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(3),
                Gravity.TOP
            )
        }
        frame.addView(webView)
        frame.addView(loadingBar)
        ViewCompat.setOnApplyWindowInsetsListener(frame) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        setContentView(frame)
        ViewCompat.requestApplyInsets(frame)

        if (savedInstanceState == null) {
            webView.loadUrl(HOME_URL)
        } else {
            webView.restoreState(savedInstanceState)
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (::webView.isInitialized && webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
        })
    }


    // The icon entries (activity-alias in the manifest) always live in the app's code package, ng.atemart.hub.
    // The installed app id can differ from it (the debug app is ng.atemart.hub.debug), so the class name is built
    // from MainActivity's own package and never from packageName.
    private fun aliasComponent(name: String) =
        ComponentName(packageName, MainActivity::class.java.name.substringBeforeLast('.') + "." + name)

    private fun isAliasEnabled(component: ComponentName, name: String): Boolean =
        when (packageManager.getComponentEnabledSetting(component)) {
            PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
            PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> name == DEFAULT_ALIAS   // the manifest enables only the default one
            else -> false
        }

    private fun setLauncherAlias(alias: String) {
        if (currentLauncherAlias == alias) return
        try {
            // Turn the new icon on first, then the others off, so the app always has one launcher entry.
            val target = aliasComponent(alias)
            if (!isAliasEnabled(target, alias)) {
                packageManager.setComponentEnabledSetting(
                    target, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP
                )
            }
            ALL_ALIASES.filter { it != alias }.forEach { name ->
                val component = aliasComponent(name)
                if (isAliasEnabled(component, name)) {
                    packageManager.setComponentEnabledSetting(
                        component, PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP
                    )
                }
            }
            currentLauncherAlias = alias
        } catch (e: Exception) {
            // Keep the current icon, but leave a trace: adb logcat -s AtemartIcon
            Log.w("AtemartIcon", "Could not switch the launcher icon to $alias", e)
        }
    }

    private fun openExternal(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, "No app is available to open this link.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun showOfflinePage() {
        val html = """
            <!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
            <style>body{font:16px system-ui;background:#fbfaf6;color:#16221a;padding:32px;text-align:center}
            h2{color:#064b29}button{background:#064b29;color:white;border:0;border-radius:9px;padding:12px 20px;font:inherit}</style>
            </head><body><h2>ÀtẹMart is temporarily unavailable</h2>
            <p>Please check your internet connection and try again.</p>
            <button onclick="location.href='$HOME_URL'">Try again</button></body></html>
        """.trimIndent()
        webView.loadDataWithBaseURL(HOME_URL, html, "text/html", "UTF-8", null)
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        if (::webView.isInitialized) {
            webView.stopLoading()
            webView.destroy()
        }
        super.onDestroy()
    }

    companion object {
        private const val HOME_URL = "https://eazylife-electronics.github.io/ATEMART-HUB/"
        private const val SITE_HOST = "eazylife-electronics.github.io"
        private const val DEFAULT_ALIAS = "Icon_default"

        // Festival id used by the website (theme.js)  ->  icon entry in AndroidManifest.xml
        private val ICON_BY_EVENT = mapOf(
            "christmas" to "Icon_christmas",
            "newyear" to "Icon_newyear",
            "easter" to "Icon_easter",
            "ramadan" to "Icon_ramadan",
            "eid-fitr" to "Icon_eid_fitr",
            "eid-adha" to "Icon_eid_adha",
            "islamic-new-year" to "Icon_islamic_new_year",
            "mawlid" to "Icon_mawlid",
            "independence" to "Icon_independence",
            "democracy" to "Icon_democracy",
            "workers" to "Icon_workers",
            "children" to "Icon_children",
            "valentine" to "Icon_valentine",
            "womens-day" to "Icon_womens_day",
            "mothers-day" to "Icon_mothers_day",
            "fathers-day" to "Icon_fathers_day",
            "blackfriday" to "Icon_blackfriday",
            "halloween" to "Icon_halloween",
            "football-ng" to "Icon_football_ng",
            "football-world" to "Icon_football_ng",
            "matchday" to "Icon_football_ng",
            "flash-sale" to "Icon_flash_sale"
        )
        private val ALL_ALIASES: Set<String> = ICON_BY_EVENT.values.toSet() + DEFAULT_ALIAS
    }
}
