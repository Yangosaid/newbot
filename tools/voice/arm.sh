#!/bin/bash
# the app's own voice engine on this computer: seconds of work for a second of speech, with 1, 2 and 4 threads
set -euo pipefail
V=1.23.2; mkdir -p v/cls v/m; curl -fsSL -o v/ort.jar "https://repo1.maven.org/maven2/com/microsoft/onnxruntime/onnxruntime/$V/onnxruntime-$V.jar"
curl -fsSL -o v/p.zip https://github.com/Yangosaid/newbot/releases/download/voice/supertonic3.zip; unzip -q v/p.zip -d v/m
javac -cp v/ort.jar -d v/cls app/src/voice/java/com/busbattle/app/Supertonic.java tools/math-tests/voice/VoiceBench.java
printf '%s\n' "en|M4|Daniel takes the lead, by one single point!" "en|M4|Ten seconds left, and only four people have it." "en|M4|Seven times eight is fifty-six. Omar missed the last one. Not this one." "en|F3|The answer was forty-two." "es|M4|La respuesta es cuarenta y dos." "en|M1|Twenty is plus before times. Three times four is twelve, plus two is fourteen." > v/l.txt
R=""; for t in 1 2 4; do for s in 5 8; do R="$R$(java -cp v/cls:v/ort.jar com.busbattle.app.VoiceBench v/m v/l.txt - $t $s | tee /dev/stderr) · "; done; done
echo "::notice title=Voice on ARM ($(lscpu | grep -m1 'Model name' | sed 's/.*: *//'))::$R"
