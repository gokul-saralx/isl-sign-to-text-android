# Sign to Text

A Windows browser prototype for the A–Z fingerspelling alphabet and a starter set of everyday Indian Sign Language signs. It processes video and photos offline on your computer.

## Start

1. Extract the ZIP to a folder.
2. Double-click **Start Sign to Text.bat**. Python 3 must be installed.
3. Open http://localhost:8765 in Edge or Chrome if a tab does not open. Keep the launcher window open while using the app.

## Try the built-in signs

- **Letters:** A–Z.
- **Everyday signs:** Afternoon, Bad, Bye-bye, Camera, Good, Hello, House, Morning, Night, Please, and Thank you.

Search **Built-in signs** to find a letter or word. Click **Start camera**, allow access, and copy the hand position shown on its card. Keep your hands visible and hold the pose for about two-thirds of a second. Lower your hands briefly before repeating a sign. You can also choose **Try example** on a letter card or upload your own photo. For C, use one hand and copy the curved shape in the photo. Either hand works.

The everyday signs use a held hand position from the labeled example. This prototype recognizes isolated poses. It does not interpret movement sequences or translate sentences. Camera angle, handedness and lighting can affect recognition. Live-signing accuracy across users has not yet been measured.

## Add an optional custom sign

1. Click **Switch to teaching** and type what the sign should add to the transcript.
2. With your camera on, click **Save example** to start the three-second countdown. Bring your hands into view and hold the pose until the example is saved. After the countdown, the app gives you up to six more seconds to get your hands in view. You can also upload a photo and save that pose. Save five distinct examples.
3. Click **Practice** beside your saved sign to test it on its own. Try the same held pose again. When you are ready to use all signs together, click **End practice**. You can also click **Switch to recognition** as soon as you finish teaching.

Hand coordinates and custom labels stay in the same browser profile at localhost:8765. **Remove** deletes the custom examples for a sign. The transcript clears when you reload.

## Vocabulary storage

The built-in catalog is stored in `vocabulary.json`. It contains a schema version, the language, each sign label, its reference image, and hand-landmark templates used for matching. The Python launcher serves the file locally. Custom examples stay in browser storage.

For a shared deployment, a database could store signs and their labeled examples separately. A backend API can publish a versioned catalog that browsers download and cache when the vocabulary changes. Camera frames can still be processed on the device. A moving sign needs time-ordered examples and a matching method designed for motion.

## Data credits

- The built-in letter examples and derived hand coordinates use the [RealSign Indian Sign Language Dataset](https://github.com/RealSign62/RealSign-Indian-Sign-Language-Dataset) by Aaptha Boggaram, Ankith Boggaram, Ashwin Srinivasa Ramanujan, Aryan Sharma and Bharathi R. The dataset is CC0 1.0. Selected previews were resized.
- The everyday-sign templates and pose diagrams are derived from [Dataset of Common phrases in Indian Sign Language](https://doi.org/10.17632/y8vg69brn2.1), version 1, by Kaushik Sanjiv Gurav, Shreya Jadhav, Aayushi Gandhi, Yash Khatri and Shweta Tiwaskar. Licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Selected hand landmarks were normalized and rendered as diagrams.
- Hand tracking uses [MediaPipe Hand Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker) and MediaPipe Tasks Vision 0.10.21. See vendor/LICENSE-MediaPipe.txt.
