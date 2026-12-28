package io.github.raysit.eyeful

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.net.http.SslError
import android.os.Message
import android.os.SystemClock
import android.util.TypedValue
import android.view.Gravity
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.inputmethod.EditorInfo
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import androidx.webkit.ScriptHandler
import androidx.webkit.UserAgentMetadata
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONException
import org.json.JSONObject

/** One page on the TV. A video's own full screen stays inside it. */
@SuppressLint("SetJavaScriptEnabled", "ViewConstructor")
class PaneView(context: Context, private val listener: Listener, profile: String? = null) : FrameLayout(context) {
  interface Listener {
    fun onPage(view: PaneView, url: String, title: String)
    fun onNews()
    fun onCrash()
  }

  private val web = WebView(context).also { if (profile != null) WebViewCompat.setProfile(it, profile) } // has to come first
  private val message = TextView(context).apply {
    gravity = Gravity.CENTER
    setBackgroundColor(0xFF15171C.toInt())
    setTextColor(Color.WHITE)
    visibility = View.GONE
  }
  private val isPrivate = profile != null
  private var isPhone: Boolean? = null
  private var wideScript: ScriptHandler? = null
  private var fullscreen: View? = null
  private var leaveFullscreen: WebChromeClient.CustomViewCallback? = null
  private var opened = "" // what was last asked for
  private var muted = false
  var isLoading = false
    private set
  private var isAsked = false // the user asked for the page that is loading, so it may send us on
  var asks: String? = null // another site that the page wants to open here
    private set
  var problem: String? = null // why there is no page
    private set
  var isFilled = false
    private set
  var mayFill = false // by itself, when a page has one main video
  private var decidedFor: String? = null // the page for which filling is settled, so that it does not undo what the user chose
  private var isFilledByItself = false
  var isForOneVideo = false // and not a page to choose from
    private set
  var video: JSONObject? = null // how the largest video on the page plays
    private set
  var pointerX = 0f
    private set
  var pointerY = 0f
    private set

  init {
    setBackgroundColor(Color.BLACK)
    web.setBackgroundColor(Color.BLACK)
    web.settings.apply {
      javaScriptEnabled = true
      domStorageEnabled = true
      mediaPlaybackRequiresUserGesture = false
      useWideViewPort = true
      loadWithOverviewMode = true
      allowFileAccess = false
      allowContentAccess = false
      setSupportMultipleWindows(true) // so that pop-ups come to onCreateWindow
      setNeedInitialFocus(false)
    }
    web.isVerticalScrollBarEnabled = false
    web.isHorizontalScrollBarEnabled = false
    web.webViewClient = object : WebViewClient() {
      override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) =
        if (request.isForMainFrame) !mayOpen(request.url.toString()) else !isWebUrl(request.url.toString())
      override fun onPageStarted(view: WebView, url: String, icon: Bitmap?) {
        video = null
        isForOneVideo = false
        isLoading = true
        listener.onNews()
      }
      override fun onPageFinished(view: WebView, url: String) {
        isAsked = false
        isLoading = false
        if (!isPrivate) CookieManager.getInstance().flush() // else a sign-in from the last half minute is lost if the TV is switched off
        applyAll()
        listener.onNews()
        // An error without a page of its own, such as an empty 502, is not reported as one.
        view.evaluateJavascript("location.protocol") { if (it == "\"chrome-error:\"" && problem == null) fail("${Uri.parse(url).host} can't be reached") }
      }
      override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
        if (request.isForMainFrame) fail("${request.url.host} can't be reached")
      }
      override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
        handler.cancel()
        val host = Uri.parse(error.url).host
        if (host == Uri.parse(opened).host) fail("The connection to $host isn't secure, so it was not opened")
      }
      override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) = report()
      override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
        listener.onCrash()
        return true
      }
    }
    web.webChromeClient = object : WebChromeClient() {
      override fun getDefaultVideoPoster(): Bitmap = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888) // instead of a large grey play symbol
      override fun onReceivedTitle(view: WebView, title: String?) = report()
      override fun onShowCustomView(view: View, callback: CustomViewCallback) {
        onHideCustomView()
        fullscreen = view
        leaveFullscreen = callback
        addView(view, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
      }
      override fun onHideCustomView() {
        fullscreen?.let(::removeView)
        fullscreen = null
        leaveFullscreen = null
      }
      /** Pop-ups stay closed. A link that wants a new window opens here instead. */
      override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, result: Message): Boolean {
        val hit = view.hitTestResult
        val link = hit.extra
        if (isUserGesture && hit.type == WebView.HitTestResult.SRC_ANCHOR_TYPE && link != null && mayOpen(link)) view.post { view.loadUrl(link) }
        return false
      }
      override fun onPermissionRequest(request: PermissionRequest) {
        // Protected video may play. No page gets a camera or microphone.
        if (PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID in request.resources) request.grant(arrayOf(PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID))
        else request.deny()
      }
    }
    addView(web, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    addView(message, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
  }

  /** A page keeps its zoom when the pane gets smaller, and its right side would be cut off. So zoom out as far as it goes: its full width. */
  private fun fit() { if (web.canZoomOut()) web.zoomBy(0.02f) }
  private val fitSoon = Runnable(::fit)

  override fun onSizeChanged(w: Int, h: Int, oldW: Int, oldH: Int) {
    super.onSizeChanged(w, h, oldW, oldH)
    postDelayed(fitSoon, 300) // the page needs a moment to take its new size, and measure() sees to a slower one
  }

  private fun fail(why: String) {
    problem = why
    message.text = "$why.\nPress OK to try again."
    message.setTextSize(TypedValue.COMPLEX_UNIT_PX, (width / 24f).coerceIn(18f, 40f))
    message.visibility = View.VISIBLE
    listener.onNews()
  }

  /** The message covers the page, so only what the user does from here on takes it away. */
  private fun forgetProblem() {
    problem = null
    message.visibility = View.GONE
    isAsked = true
  }

  /** The desktop version of sites, or the one for phones. */
  private fun useVersion(phone: Boolean) {
    isPhone = phone
    val standard = WebSettings.getDefaultUserAgent(context)
    val version = Regex("Chrome/(\\d+)").find(standard)?.groupValues?.get(1) ?: "120"
    web.settings.userAgentString = if (phone) null else "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/$version.0.0.0 Safari/537.36"
    if (WebViewFeature.isFeatureSupported(WebViewFeature.USER_AGENT_METADATA)) {
      WebSettingsCompat.setUserAgentMetadata(web.settings, UserAgentMetadata.Builder().apply { if (!phone) setMobile(false).setPlatform("Linux").setModel("") }.build())
    }
    wideScript?.remove()
    wideScript = if (!phone && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) WebViewCompat.addDocumentStartJavaScript(web, WIDE, setOf("*")) else null
  }

  private fun report() {
    val url = web.url ?: return
    if (!isWebUrl(url)) return
    opened = url
    listener.onPage(this, url, if (problem == null) web.title ?: "" else "")
  }

  /** A page may go on within its own site. For another one it needs your permission, because adverts do this too. */
  private fun mayOpen(url: String): Boolean {
    if (!isWebUrl(url)) return false // no other apps
    if (isAsked || isSameSite(url, opened) || isSearch(opened)) return true
    asks = url
    listener.onNews()
    return false
  }

  fun answer(isAllowed: Boolean) {
    val url = asks
    asks = null
    if (isAllowed && url != null) load(url)
  }

  private fun load(url: String) {
    forgetProblem()
    opened = url
    isFilled = false
    asks = null
    web.loadUrl(url)
  }

  /** Opens the page, unless it is already here. */
  fun show(url: String, phone: Boolean) {
    val isOther = phone != isPhone
    if (isOther) useVersion(phone)
    if (isOther || url != opened) load(url)
  }

  fun mute(on: Boolean) {
    muted = on
    if (WebViewFeature.isFeatureSupported(WebViewFeature.MUTE_AUDIO)) WebViewCompat.setAudioMuted(web, on)
    else web.evaluateJavascript("document.querySelectorAll('video,audio').forEach((m) => { m.muted = $on; })", null)
  }

  val canGoBack get() = fullscreen != null || web.canGoBack()
  fun back() = when {
    fullscreen != null -> leaveFullscreen?.onCustomViewHidden() ?: Unit
    web.canGoBack() -> { forgetProblem(); web.goBack() }
    else -> Unit
  }
  fun reload() {
    forgetProblem()
    web.loadUrl(opened)
  }
  fun playPause() = web.evaluateJavascript("(() => { const v = $LARGEST; if (v) v.paused ? v.play() : v.pause(); })()", null)

  /** What the user chose, which stays that way for this page. */
  fun choose(filled: Boolean) {
    decidedFor = web.url
    isFilledByItself = false
    fill(filled)
  }

  /** A page that is there for one video, and not one to choose from, shows only that video. */
  private fun fillByItself(video: JSONObject?) {
    val page = web.url ?: return
    val isMain = video != null && video.optInt("height") > 0 && video.optDouble("part") >= .4 && (Uri.parse(page).path ?: "").length > 1
    isForOneVideo = isMain
    if (page == decidedFor) return
    if (isFilled && isFilledByItself) {
      if (isMain) decidedFor = page else fill(false)
    } else if (mayFill && !isFilled && isMain && !video.optBoolean("paused")) {
      decidedFor = page
      isFilledByItself = true
      fill(true)
      listener.onNews()
    }
  }

  /** Shows only the largest video of the page, as large as the pane. */
  private fun fill(on: Boolean) {
    isFilled = on
    web.evaluateJavascript(
      """(() => {
        document.getElementById('eyeful-fill')?.remove();
        for (const el of document.querySelectorAll('.eyeful-video, .eyeful-around')) el.classList.remove('eyeful-video', 'eyeful-around');
        const video = $on ? $LARGEST : null;
        if (!video) return;
        video.classList.add('eyeful-video');
        for (let el = video.parentElement; el; el = el.parentElement) el.classList.add('eyeful-around');
        const style = document.createElement('style');
        style.id = 'eyeful-fill';
        style.textContent = `html, body { overflow: hidden !important; background: #000 !important; }
          body * { visibility: hidden !important; }
          .ytp-skip-ad-button, .ytp-skip-ad-button *, .ytp-ad-skip-button-modern, .ytp-ad-skip-button-modern * { visibility: visible !important; }
          .eyeful-around { transform: none !important; filter: none !important; perspective: none !important; contain: none !important; will-change: auto !important; container-type: normal !important; backdrop-filter: none !important; }
          .eyeful-video { visibility: visible !important; position: fixed !important; inset: 0 !important; margin: 0 !important; width: 100vw !important; height: 100vh !important;
            max-width: none !important; max-height: none !important; object-fit: contain !important; transform: none !important; z-index: 2147483647 !important; background: #000 !important; }`;
        document.head.append(style);
      })()""", null,
    )
  }

  private fun applyAll() {
    mute(muted)
    if (isFilled) fill(true)
    report()
  }

  /** Looks how the video plays, and calls back if that is news. */
  fun measure(changed: () -> Unit) {
    fit()
    web.evaluateJavascript(
      """(() => { const v = $LARGEST; if (!v) return null; const q = v.getVideoPlaybackQuality();
        return { height: v.videoHeight, part: Math.round(10 * v.offsetWidth / innerWidth) / 10, frames: q.totalVideoFrames, dropped: q.droppedVideoFrames, paused: v.paused, waiting: !v.paused && v.readyState < 3 }; })()""",
    ) { text ->
      val now = try { JSONObject(text) } catch (_: JSONException) { null }
      fillByItself(now)
      if (now.toString() != video.toString()) {
        // Of the frames since last time, how many were too late.
        val frames = (now?.optInt("frames") ?: 0) - (video?.optInt("frames") ?: 0)
        val dropped = (now?.optInt("dropped") ?: 0) - (video?.optInt("dropped") ?: 0)
        now?.put("late", if (frames > 0 && dropped >= 0) 100 * dropped / frames else 0)
        video = now
        changed()
      }
    }
  }

  // ----- the phone as a touchpad -----

  fun movePointer(dx: Float, dy: Float) {
    pointerX = (pointerX + dx * width).coerceIn(0f, maxOf(0f, width - 1f))
    pointerY = (pointerY + dy * height).coerceIn(0f, maxOf(0f, height - 1f))
  }

  /** In pixels. Returns how far it went past the top or bottom, which is for scrolling. */
  fun pushPointer(dx: Float, dy: Float): Float {
    val past = pointerY + dy - (pointerY + dy).coerceIn(0f, maxOf(0f, height - 1f))
    movePointer(dx / maxOf(1, width), dy / maxOf(1, height))
    return past
  }

  /** To a place in the pane, from 0 to 1. */
  fun setPointer(x: Float, y: Float) {
    pointerX = (x * width).coerceIn(0f, maxOf(0f, width - 1f))
    pointerY = (y * height).coerceIn(0f, maxOf(0f, height - 1f))
  }

  fun centerPointer() {
    pointerX = width / 2f
    pointerY = height / 2f
  }

  /** Only if needed: on a TV, asking again moves from a text field to the first button of the page. */
  private fun focusPage() { if (!web.hasFocus()) web.requestFocus() }

  fun tap() {
    focusPage()
    val at = SystemClock.uptimeMillis()
    val target = fullscreen ?: web
    for ((action, time) in listOf(MotionEvent.ACTION_DOWN to at, MotionEvent.ACTION_UP to at + 60)) {
      val event = MotionEvent.obtain(at, time, action, pointerX, pointerY, 0)
      event.source = InputDevice.SOURCE_TOUCHSCREEN
      target.dispatchTouchEvent(event)
      event.recycle()
    }
  }

  fun scroll(steps: Float) {
    val at = SystemClock.uptimeMillis()
    val place = arrayOf(MotionEvent.PointerCoords().apply { x = pointerX; y = pointerY; setAxisValue(MotionEvent.AXIS_VSCROLL, steps) })
    val finger = arrayOf(MotionEvent.PointerProperties().apply { id = 0; toolType = MotionEvent.TOOL_TYPE_MOUSE })
    val event = MotionEvent.obtain(at, at, MotionEvent.ACTION_SCROLL, 1, finger, place, 0, 0, 1f, 1f, 0, 0, InputDevice.SOURCE_MOUSE, 0)
    web.dispatchGenericMotionEvent(event)
    event.recycle()
  }

  fun type(text: String) {
    focusPage()
    web.onCreateInputConnection(EditorInfo())?.commitText(text, 1)
  }

  fun press(keyCode: Int) {
    focusPage()
    for (action in listOf(KeyEvent.ACTION_DOWN, KeyEvent.ACTION_UP)) web.dispatchKeyEvent(KeyEvent(action, keyCode))
  }

  fun clearCache() = web.clearCache(true)
  fun pause() = web.onPause()
  fun resume() = web.onResume()
  fun destroy() {
    removeCallbacks(fitSoon)
    removeAllViews()
    web.destroy()
  }

  private companion object {
    /** Desktop sites need this much room, and are then made smaller to fit the pane. */
    const val WIDE = """(() => {
      if (window !== window.top) return;
      const wanted = 'width=1200';
      const fix = () => { for (const m of document.querySelectorAll('meta[name=viewport]')) if (m.content !== wanted) m.content = wanted; };
      const early = new MutationObserver(fix);
      early.observe(document, { childList: true, subtree: true });
      addEventListener('DOMContentLoaded', () => {
        early.disconnect();
        if (!document.querySelector('meta[name=viewport]')) document.head.append(Object.assign(document.createElement('meta'), { name: 'viewport' }));
        fix();
        new MutationObserver(fix).observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ['content'] });
      });
    })()"""
    const val LARGEST = "[...document.querySelectorAll('video')].sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight)[0]"
  }
}
