# ISL Sign to Text for Android

An offline Android prototype for recognizing held Indian Sign Language poses. The app opens the rear camera after camera permission is granted. Use **Use front camera** to switch cameras. Stop the camera when you are done. If the app goes into the background, it pauses the camera and you can start it again when you return.

The app includes A–Z and everyday signs such as Bad, Good, Hello, Morning, Night, Please, and Thank you. Search for **Hey** or **Hi** to find **Hello**. Search the vocabulary, try the built-in reference images, or choose a photo from the device. You can teach and practice custom signs, edit the transcript, add spaces, clear it, and copy it to the Android clipboard. Recognition and saved examples stay on the device. The app translates held poses. Continuous signing and signs that depend on movement require a different recognition method.

## Download and install

The APK requires Android 8.0 or newer and an up-to-date Android System WebView.

1. Open the [latest GitHub release](https://github.com/gokul-saralx/isl-sign-to-text-android/releases/latest). Under **Assets**, download the file ending in `.apk`.
2. On your phone, open the APK from **Files → Downloads**. If Android asks, allow installation from the app you used to open the file, then tap **Install**.
3. Open **ISL Sign to Text** and allow camera access. The rear camera starts automatically. To use a saved image, choose **Try a photo**.

If you have the previous APK from this project, install the update over it to keep your taught signs.

## Getting a clear match

The app reads each recognized letter or word aloud as it enters the transcript using Android's text-to-speech engine. Turn off **Speak recognized signs** in the transcript controls to mute it.

Open a letter's **Try example** first to see the intended pose. In camera mode, keep the whole hand or both hands in view, match the palm angle shown on the card, and hold briefly. Wait for **Added** in the camera status, then lower your hands before repeating the same letter. If the camera shows **No clear match**, try better lighting or change the angle to match the reference.

## Build locally

Install Python 3, JDK 17, Android SDK Platform 35, and Android SDK Build-Tools 35.0.0. Set `JAVA_HOME` and `ANDROID_SDK_ROOT`, then run:

```sh
python build_apk.py
```

The signed APK is created at `build/ISL-Sign-to-Text.apk`. The script generates a local signing key in `build/` when needed. Keep that key if you want later APKs from the same checkout to update an existing installation. The repository excludes keys and build output.

## Source layout

- `app/src/main/java/` contains the Android activity, camera permission handling, photo picker, and clipboard integration.
- `app/src/main/assets/` contains the offline interface and MediaPipe runtime, model, and vocabulary.
- `app/src/main/assets/vocabulary.json` contains the versioned vocabulary and pose templates. See [data credits and the browser prototype notes](DATA-AND-WEB.md).
