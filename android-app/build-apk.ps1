$ErrorActionPreference = "Stop"

$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "$env:LOCALAPPDATA\Android\Sdk" }
$jbr = "C:\Program Files\Android\Android Studio\jbr\bin"
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:PATH = "$jbr;$env:PATH"
$buildTools = Join-Path $sdk "build-tools\36.1.0"
$platformJar = Join-Path $sdk "platforms\android-36\android.jar"

$root = "C:\ShopControl\android-app"
$out = Join-Path $root "build"
$gen = Join-Path $out "gen"
$obj = Join-Path $out "obj"
$resFlat = Join-Path $out "res.zip"
$unalignedApk = Join-Path $out "app-unaligned.apk"
$alignedApk = Join-Path $out "app-aligned.apk"
$signedApk = "C:\ShopControl\apps\web\public\downloads\ShopControl.apk"
$keystore = "$env:USERPROFILE\.android\shopcontrol-release.jks"

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Force -Path $gen, $obj, (Split-Path $signedApk) | Out-Null

# 1. Compile Android resources with aapt2
& (Join-Path $buildTools "aapt2.exe") compile --dir (Join-Path $root "res") -o $resFlat
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# 2. Link resources and generate R.java + base APK
& (Join-Path $buildTools "aapt2.exe") link `
  -I $platformJar `
  --manifest (Join-Path $root "AndroidManifest.xml") `
  --java $gen `
  -o $unalignedApk `
  $resFlat
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# 3. Compile Java sources (R.java + MainActivity.java) for JVM 1.8 / Android D8
$rJava = Join-Path $gen "com\shopcontrol\app\R.java"
$mainJava = Join-Path $root "src\com\shopcontrol\app\MainActivity.java"
& (Join-Path $jbr "javac.exe") --release 8 -Xlint:-options -classpath $platformJar -d $obj $rJava $mainJava
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# 4. Convert .class files to classes.dex with d8
$classFiles = Get-ChildItem -Path $obj -Recurse -Filter "*.class" | ForEach-Object { $_.FullName }
& (Join-Path $buildTools "d8.bat") --release --lib $platformJar --output $out $classFiles
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# 5. Add classes.dex to APK via jar uf
Set-Location $out
& (Join-Path $jbr "jar.exe") uf $unalignedApk "classes.dex"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# 6. Align APK on 4-byte boundary
& (Join-Path $buildTools "zipalign.exe") -f 4 $unalignedApk $alignedApk
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# 7. Sign release APK with apksigner
& (Join-Path $buildTools "apksigner.bat") sign `
  --ks $keystore `
  --ks-key-alias "shopcontrol" `
  --ks-pass "pass:ShopControl2026!" `
  --key-pass "pass:ShopControl2026!" `
  --out $signedApk `
  $alignedApk
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

& (Join-Path $buildTools "apksigner.bat") verify --print-certs $signedApk
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Get-Item $signedApk | Select-Object FullName, Length
