package org.coinmanmafia.coinpins

import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Rect
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.MediaStore
import android.util.Log
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.PixelCopy
import android.view.View
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.Toast
import androidx.activity.BackEventCompat
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class MainActivity : ComponentActivity() {

    private lateinit var web: WebView
    private lateinit var swipe: SwipeRefreshLayout
    private lateinit var back: OnBackPressedCallback
    private lateinit var script: String
    private var injectedAtDocumentStart = false
    private var touchX = 0f
    private var touchY = 0f
    private val io = Executors.newSingleThreadExecutor()
    private val ui = Handler(Looper.getMainLooper())

    // Feed snapshot (see "Back to the feed" below)
    private lateinit var cover: ImageView
    private var feedShot: Bitmap? = null
    private var revealToken: Any? = null

    @SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)

        WebView.setWebContentsDebuggingEnabled(BuildConfig.COIN_DEBUG)

        // root (padded for system bars) > [feed snapshot behind] + [pull-to-refresh > WebView]
        val root = FrameLayout(this)
        cover = ImageView(this).apply {
            scaleType = ImageView.ScaleType.FIT_XY
            visibility = View.INVISIBLE
        }
        swipe = SwipeRefreshLayout(this)
        web = WebView(this)
        swipe.addView(web, FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
        root.addView(cover, FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
        root.addView(swipe, FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
        setContentView(root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        setUpPullToRefresh()
        setUpWebView()
        setUpPredictiveBack()
        setUpLongPressSave()

        if (savedInstanceState != null) {
            web.restoreState(savedInstanceState)
        } else {
            web.loadUrl(startUrl(intent))
        }
        back.isEnabled = web.canGoBack()
    }

    // Pull to refresh

    private fun setUpPullToRefresh() {
        swipe.setColorSchemeColors(0xFFD61E22.toInt())               // pin red
        swipe.setProgressBackgroundColorSchemeColor(0xFFF7C426.toInt()) // coin gold
        swipe.setOnRefreshListener { web.reload() }
        // Only when the page itself is scrolled to the very top.
        swipe.setOnChildScrollUpCallback { _, _ -> web.scrollY > 0 || web.canScrollVertically(-1) }
    }

    // WebView and ad-filter injection

    @SuppressLint("SetJavaScriptEnabled")
    private fun setUpWebView() {
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = true
            // Drop the WebView marker so Pinterest treats this as plain mobile Chrome.
            userAgentString = userAgentString.replace("; wv", "")
        }
        CookieManager.getInstance().setAcceptCookie(true)

        script = "window.__COIN_DEBUG=${BuildConfig.COIN_DEBUG};\n" +
            assets.open("inject.js").bufferedReader().use { it.readText() }

        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(web, script, PINTEREST_ORIGINS)
            injectedAtDocumentStart = true
        } else {
            Log.w(TAG, "DOCUMENT_START_SCRIPT unsupported; falling back to onPageStarted injection")
        }

        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri = request.url
                if (uri.scheme == "https" && isPinterestHost(uri.host)) return false
                if (uri.scheme == "intent" || uri.scheme == "pinterest") return true // never bounce to the real app
                runCatching { startActivity(Intent(Intent.ACTION_VIEW, uri)) }
                return true
            }

            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                if (!injectedAtDocumentStart) view.evaluateJavascript(script, null)
            }

            override fun onPageFinished(view: WebView, url: String?) {
                swipe.isRefreshing = false
            }

            // Pinterest is a single-page app, so this also fires on in-page navigation.
            override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
                back.isEnabled = view.canGoBack()
            }
        }
    }

    // Predictive back: the page shrinks and slides with your thumb as you swipe.
    // With no history left the callback is off, so Android plays its own
    // back-to-home animation. Going back to the feed, the snapshot of the feed
    // sits behind the shrinking page, like the screen you are going back to.

    private fun setUpPredictiveBack() {
        val shift = 40 * resources.displayMetrics.density
        back = object : OnBackPressedCallback(false) {
            override fun handleOnBackStarted(backEvent: BackEventCompat) {
                showFeedShot()
            }

            override fun handleOnBackProgressed(backEvent: BackEventCompat) {
                val p = backEvent.progress
                val dir = if (backEvent.swipeEdge == BackEventCompat.EDGE_LEFT) 1f else -1f
                web.scaleX = 1f - 0.08f * p
                web.scaleY = 1f - 0.08f * p
                web.translationX = dir * shift * p
            }

            override fun handleOnBackPressed() {
                // A button or gesture without preview skips handleOnBackStarted.
                val toFeed = cover.visibility == View.VISIBLE || showFeedShot()
                web.goBack()
                settle()
                if (toFeed) {
                    web.alpha = 0f // the snapshot shows through until the feed is drawn
                    waitForFeed()
                }
            }

            override fun handleOnBackCancelled() {
                settle()
                if (revealToken == null) hideCover()
            }
        }
        onBackPressedDispatcher.addCallback(this, back)
    }

    private fun settle() {
        web.animate().scaleX(1f).scaleY(1f).translationX(0f).setDuration(180).start()
    }

    // Back to the feed. Pinterest redraws the feed at the top, jumps to the old
    // position, then draws the tiles there a frame or two later, so going back
    // flashed the top of the feed and then a blank page (measured on the phone,
    // Dec 2026). Every touch on the feed copies the screen (a quick GPU copy), so
    // the last copy is the feed as it was when a pin was opened. Going back, that
    // copy is shown and the page stays hidden until inject.js says the tiles at
    // the old position are drawn (or 900 ms pass), then fades in over it.

    private fun captureFeed() {
        if (cover.visibility == View.VISIBLE || web.width == 0 || web.height == 0) return
        val bmp = feedShot?.takeIf { it.width == web.width && it.height == web.height }
            ?: Bitmap.createBitmap(web.width, web.height, Bitmap.Config.ARGB_8888)
        val at = IntArray(2).also { web.getLocationInWindow(it) }
        val area = Rect(at[0], at[1], at[0] + web.width, at[1] + web.height)
        runCatching {
            PixelCopy.request(window, area, bmp, { result ->
                feedShot = if (result == PixelCopy.SUCCESS) bmp else null
            }, ui)
        }.onFailure { Log.w(TAG, "feed snapshot failed", it) }
    }

    private fun backGoesToFeed(): Boolean {
        val history = web.copyBackForwardList()
        val i = history.currentIndex - 1
        return i >= 0 && isHomeFeedUrl(history.getItemAtIndex(i)?.url)
    }

    /** Puts the feed snapshot behind the page if back leads to the feed. */
    private fun showFeedShot(): Boolean {
        val shot = feedShot ?: return false
        if (shot.width != web.width || shot.height != web.height || !backGoesToFeed()) return false
        cover.setImageBitmap(shot)
        cover.visibility = View.VISIBLE
        return true
    }

    private fun hideCover() {
        cover.visibility = View.INVISIBLE
        cover.setImageDrawable(null)
    }

    private fun waitForFeed() {
        val token = Any().also { revealToken = it }
        val start = SystemClock.uptimeMillis()
        val poll = object : Runnable {
            override fun run() {
                if (revealToken !== token) return
                val waited = SystemClock.uptimeMillis() - start
                if (waited > 900) {
                    Log.d(TAG, "back to feed: not ready after ${waited} ms, showing it anyway")
                    reveal(token)
                    return
                }
                val again = this
                web.evaluateJavascript("!!(window.__coinFeedReady && window.__coinFeedReady())") { ready ->
                    if (ready == "true") {
                        Log.d(TAG, "back to feed: ready after ${SystemClock.uptimeMillis() - start} ms")
                        reveal(token)
                    } else {
                        ui.postDelayed(again, 32)
                    }
                }
            }
        }
        ui.postDelayed(poll, 50)
    }

    private fun reveal(token: Any) {
        if (revealToken !== token) return
        revealToken = null
        web.animate().alpha(1f).setDuration(120).withEndAction { hideCover() }.start()
    }

    // Long-press an image to save it to Pictures/coin pins

    @SuppressLint("ClickableViewAccessibility")
    private fun setUpLongPressSave() {
        web.setOnTouchListener { _, e ->
            if (e.actionMasked == MotionEvent.ACTION_DOWN) {
                touchX = e.x
                touchY = e.y
                if (onHomeFeed()) captureFeed()
            }
            false
        }
        web.setOnLongClickListener {
            // Off on the home feed: a held finger while scrolling kept saving pins by
            // accident there. Returning true swallows the press, so the WebView's own
            // long-press (text selection, link drag) doesn't happen either.
            if (onHomeFeed()) return@setOnLongClickListener true
            val hit = web.hitTestResult
            val direct = hit.extra?.takeIf {
                hit.type == WebView.HitTestResult.IMAGE_TYPE ||
                    hit.type == WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE
            }
            if (direct != null && direct.startsWith("http")) {
                saveImage(direct)
            } else {
                // Pinterest often lays a transparent link over the image, so ask the page.
                @Suppress("DEPRECATION") val s = web.scale
                val js = "(function(x,y){var a=document.elementsFromPoint(x,y);" +
                    "for(var i=0;i<a.length;i++){var e=a[i];" +
                    "if(e.tagName==='IMG'&&(e.currentSrc||e.src))return e.currentSrc||e.src;}return '';})" +
                    "(${touchX / s},${touchY / s})"
                web.evaluateJavascript(js) { result ->
                    // evaluateJavascript hands back a JSON-encoded string
                    val url = runCatching { JSONArray("[$result]").getString(0) }.getOrDefault("")
                    if (url.startsWith("http")) saveImage(url)
                }
            }
            true
        }
    }

    /** The home feed is the site root ("/"); Pinterest is a single-page app, so web.url tracks in-page navigation. */
    private fun onHomeFeed(): Boolean = isHomeFeedUrl(web.url)

    private fun isHomeFeedUrl(url: String?): Boolean {
        val uri = url?.let { runCatching { Uri.parse(it) }.getOrNull() } ?: return false
        return isPinterestHost(uri.host) && (uri.path.isNullOrEmpty() || uri.path == "/")
    }

    private fun saveImage(url: String) {
        web.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
        // WebView methods (including getSettings) throw off the main thread, so read
        // the user agent here, before handing over to the background thread.
        val userAgent = web.settings.userAgentString
        io.execute {
            // Try each size in turn until one both downloads and saves.
            val saved = imageCandidates(url).any { candidate ->
                fetch(candidate, userAgent)?.let { (bytes, mime) -> writeToGallery(bytes, mime) } == true
            }
            runOnUiThread {
                Toast.makeText(this, if (saved) "Saved to coin pins" else "Couldn't save that one", Toast.LENGTH_SHORT).show()
            }
        }
    }

    /** Pinterest serves sizes as /236x/, /474x/, /736x/, /originals/. Try the biggest first. */
    private fun imageCandidates(url: String): List<String> {
        val host = runCatching { Uri.parse(url).host }.getOrNull().orEmpty()
        if (!host.endsWith("pinimg.com")) return listOf(url)
        val size = Regex("/(\\d+x\\d*|originals)/")
        return listOf(
            size.replaceFirst(url, "/originals/"),
            size.replaceFirst(url, "/736x/"),
            url,
        ).distinct()
    }

    /** Runs on the background thread: must not touch the WebView. */
    private fun fetch(url: String, userAgent: String): Pair<ByteArray, String>? = runCatching {
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.connectTimeout = 10_000
        conn.readTimeout = 20_000
        conn.setRequestProperty("User-Agent", userAgent)
        try {
            if (conn.responseCode != 200) {
                Log.w(TAG, "save: HTTP ${conn.responseCode} for $url")
                return@runCatching null
            }
            val mime = conn.contentType?.substringBefore(';')?.trim().orEmpty()
            if (!mime.startsWith("image/")) {
                Log.w(TAG, "save: not an image ($mime) at $url")
                return@runCatching null
            }
            val bytes = conn.inputStream.use { it.readBytes() }
            if (bytes.size > MAX_BYTES) {
                Log.w(TAG, "save: too big (${bytes.size} bytes) at $url")
                null
            } else {
                bytes to mime
            }
        } finally {
            conn.disconnect()
        }
    }.onFailure { Log.w(TAG, "save: download failed for $url", it) }.getOrNull()

    private fun writeToGallery(bytes: ByteArray, mime: String): Boolean {
        val ext = when (mime) {
            "image/png" -> "png"
            "image/webp" -> "webp"
            "image/gif" -> "gif"
            else -> "jpg"
        }
        val values = ContentValues().apply {
            put(MediaStore.Images.Media.DISPLAY_NAME, "coin-pins-${System.currentTimeMillis()}.$ext")
            put(MediaStore.Images.Media.MIME_TYPE, mime)
            put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/coin pins")
            put(MediaStore.Images.Media.IS_PENDING, 1)
        }
        val uri = runCatching { contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) }
            .onFailure { Log.w(TAG, "save: gallery insert failed", it) }.getOrNull()
        if (uri == null) {
            Log.w(TAG, "save: gallery insert returned no uri")
            return false
        }
        return runCatching {
            contentResolver.openOutputStream(uri)?.use { it.write(bytes) } ?: error("no stream")
            values.clear()
            values.put(MediaStore.Images.Media.IS_PENDING, 0)
            contentResolver.update(uri, values, null, null)
            true
        }.getOrElse {
            Log.w(TAG, "save: gallery write failed", it)
            runCatching { contentResolver.delete(uri, null, null) }
            false
        }
    }

    // Lifecycle and links

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        intent.data?.let { web.loadUrl(startUrl(intent)) }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onPause() {
        super.onPause()
        CookieManager.getInstance().flush()
    }

    override fun onDestroy() {
        ui.removeCallbacksAndMessages(null)
        io.shutdown()
        super.onDestroy()
    }

    private fun startUrl(intent: Intent?): String {
        val data: Uri? = intent?.data
        return if (data != null && isPinterestHost(data.host)) data.toString() else HOME
    }

    companion object {
        private const val TAG = "coinpins"
        private const val HOME = "https://www.pinterest.co.uk/"
        private const val MAX_BYTES = 40 * 1024 * 1024

        private val PINTEREST_ORIGINS = setOf(
            "https://pinterest.co.uk",
            "https://*.pinterest.co.uk",
            "https://pinterest.com",
            "https://*.pinterest.com",
        )

        fun isPinterestHost(host: String?): Boolean {
            if (host == null) return false
            return host == "pin.it" ||
                host == "pinterest.co.uk" || host.endsWith(".pinterest.co.uk") ||
                host == "pinterest.com" || host.endsWith(".pinterest.com")
        }
    }
}
