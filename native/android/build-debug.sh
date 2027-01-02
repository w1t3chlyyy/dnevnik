set -e
D=${ANDROID_SDK_ROOT:?}
B=$D/build-tools/35.0.0
J=$D/platforms/android-35/android.jar
D=$(mktemp -d)
OUTPUT="$PWD/Larpix.apk"
mkdir -p $D/classes $D/out
javac -source 8 -target 8 -proc:none -classpath $J -d $D/classes MainActivity.java
$B/d8 --lib $J --min-api 26 --output $D/out $D/classes/app/larpix/chat/*.class
$B/aapt2 compile --dir res -o $D/res.zip
$B/aapt2 link --manifest AndroidManifest.xml -I $J -o $D/app.apk $D/res.zip
cd $D/out
zip -q -j ../app.apk classes.dex
$B/zipalign -f 4 ../app.apk ../aligned.apk
export PASS=android
mkdir -p "$HOME/.android"
if [ ! -f "$HOME/.android/larpix-dev.jks" ]; then keytool -genkeypair -keystore "$HOME/.android/larpix-dev.jks" -alias androiddebugkey -storepass:env PASS -keypass:env PASS -dname CN=LarpixDebug -keyalg RSA -validity 3000; fi
$B/apksigner sign --ks "$HOME/.android/larpix-dev.jks" --ks-pass env:PASS --out "$OUTPUT" ../aligned.apk
$B/apksigner verify --verbose "$OUTPUT"
