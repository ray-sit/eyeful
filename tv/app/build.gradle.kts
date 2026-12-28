plugins { id("com.android.application") }

// The app has the version of the whole project.
val version = Regex("\"version\": \"(\\d+)\\.(\\d+)\\.(\\d+)\"").find(rootProject.file("../package.json").readText())!!.groupValues.drop(1)

android {
  namespace = "io.github.raysit.eyeful"
  compileSdk = 37
  defaultConfig {
    applicationId = "io.github.raysit.eyeful"
    minSdk = 26
    targetSdk = 36
    versionName = version.joinToString(".")
    versionCode = version.fold(0) { code, part -> code * 1000 + part.toInt() }
  }
  buildTypes {
    release {
      isMinifyEnabled = true
      isShrinkResources = true
      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
    }
  }
  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }
}

dependencies {
  implementation("androidx.webkit:webkit:1.14.0") // to mute one page and not the others
  implementation("com.google.zxing:core:3.6.0") // the QR code
  testImplementation("junit:junit:4.13.2")
  testImplementation("org.json:json:20250517") // Android has its own
}
