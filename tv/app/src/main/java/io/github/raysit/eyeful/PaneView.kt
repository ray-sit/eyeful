package io.github.raysit.eyeful

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.os.Message
import android.os.SystemClock
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.inputmethod.EditorInfo
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONException
import org.json.JSONObject

/** One page on the TV. A video's own full screen stays inside it. */
@SuppressLint("SetJavaScriptEnabled", "ViewConstructor")
class PaneView(context: Context, private val listener: Listener) : FrameLayout(context) {
  interface Listener {
    fun onPage(view: PaneView, url: String, title: String)
    fun onAsk()
    fun onCrash()
  }

  private val web = WebView(context)
  private var fullscreen: View? = null
  private var leaveFullscreen: WebChromeClient.CustomViewCallback? = null
  private var opened = "" // what was last asked for
  private var muted = false
  private var isAsked = false // the user asked for the page that is loading, so it may send us on
  var asks: String? = null // another site that the page wants to open here
    private set
  var isFilled = false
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
      override fun onPageStarted(view: WebView, url: String, icon: Bitmap?) { video = null }
      override fun onPageFinished(view: WebView, url: String) {
        isAsked = false
        applyAll()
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
  }

  private fun report() {
    val url = web.url ?: return
    if (!isWebUrl(url)) return
    opened = url
    listener.onPage(this, url, web.title ?: "")
  }

  /** A page may go on within its own site. For another one it needs your permission, because adverts do this too. */
  private fun mayOpen(url: String): Boolean {
    if (!isWebUrl(url)) return false // no other apps
    if (isAsked || isSameSite(url, opened) || isSearch(opened)) return true
    asks = url
    listener.onAsk()
    return false
  }

  fun answer(isAllowed: Boolean) {
    val url = asks
    asks = null
    if (isAllowed && url != null) load(url)
  }

  private fun load(url: String) {
    isAsked = true
    opened = url
    isFilled = false
    asks = null
    web.loadUrl(url)
  }

  /** Opens the page, unless it is already here. */
  fun show(url: String) {
    if (url != opened) load(url)
  }

  fun mute(on: Boolean) {
    muted = on
    if (WebViewFeature.isFeatureSupported(WebViewFeature.MUTE_AUDIO)) WebViewCompat.setAudioMuted(web, on)
    else web.evaluateJavascript("document.querySelectorAll('video,audio').forEach((m) => { m.muted = $on; })", null)
  }

  fun back() = when {
    fullscreen != null -> leaveFullscreen?.onCustomViewHidden() ?: Unit
    web.canGoBack() -> { isAsked = true; web.goBack() }
    else -> Unit
  }
  fun reload() = web.reload()
  fun playPause() = web.evaluateJavascript("(() => { const v = $LARGEST; if (v) v.paused ? v.play() : v.pause(); })()", null)

  /** Shows only the largest video of the page, as large as the pane. */
  fun fill(on: Boolean) {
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
  fun measure(changed: () -> Unit) = web.evaluateJavascript(
    """(() => { const v = $LARGEST; if (!v) return null; const q = v.getVideoPlaybackQuality();
      return { height: v.videoHeight, frames: q.totalVideoFrames, dropped: q.droppedVideoFrames, paused: v.paused, waiting: !v.paused && v.readyState < 3 }; })()""",
  ) { text ->
    val now = try { JSONObject(text) } catch (_: JSONException) { null }
    if (now.toString() != video.toString()) {
      // Of the frames since last time, how many were too late.
      val frames = (now?.optInt("frames") ?: 0) - (video?.optInt("frames") ?: 0)
      val dropped = (now?.optInt("dropped") ?: 0) - (video?.optInt("dropped") ?: 0)
      now?.put("late", if (frames > 0 && dropped >= 0) 100 * dropped / frames else 0)
      video = now
      changed()
    }
  }

  // ----- the phone as a touchpad -----

  fun movePointer(dx: Float, dy: Float) {
    pointerX = (pointerX + dx * width).coerceIn(0f, maxOf(0f, width - 1f))
    pointerY = (pointerY + dy * height).coerceIn(0f, maxOf(0f, height - 1f))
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

  fun pause() = web.onPause()
  fun resume() = web.onResume()
  fun destroy() {
    removeAllViews()
    web.destroy()
  }

  private companion object {
    const val LARGEST = "[...document.querySelectorAll('video')].sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight)[0]"
  }
}
