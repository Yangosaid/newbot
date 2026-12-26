# Hand capture (MediaPipe)
Records the finger movement of a real person in a video and saves it as joint angles that the game plays back.

    pip install mediapipe opencv-python-headless   # Linux also needs: apt-get install libegl1 libgles2
    curl -o hand_landmarker.task https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task
    python3 capture.py video.mp4 out.json

Tested on three uploaded cuber videos: hands found in 96%, 66% and 18% of frames (the last one is too dark or blurry).
The 96% clip became `app/src/main/assets/mocap/grip.json` (15 joint curves per hand at 15 fps).
MediaPipe and the model are Apache-2.0.
