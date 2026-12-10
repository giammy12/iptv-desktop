$root = "C:\Users\gianm\iptv-desktop\native"
$adb = "C:\Users\gianm\AppData\Local\Android\Sdk\platform-tools\adb.exe"
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:ANDROID_HOME = "C:\Users\gianm\AppData\Local\Android\Sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$log = Join-Path $root "watch.log"
$last = ""

while ($true) {
    $files = Get-ChildItem "$root\shared\src", "$root\androidApp\src" -Recurse -File -Include *.kt, *.xml, *.kts -ErrorAction SilentlyContinue
    $stamp = ($files | Sort-Object FullName | ForEach-Object { "$($_.FullName)|$($_.LastWriteTimeUtc.Ticks)" }) -join ";"
    if ($stamp -ne $last) {
        $last = $stamp
        Start-Sleep -Seconds 2
        Write-Host "[watcher] build + install..."
        Push-Location $root
        & ".\gradlew.bat" :androidApp:installDebug --console=plain 2>&1 | Tee-Object -FilePath $log | Select-Object -Last 4
        if ($LASTEXITCODE -eq 0) {
            & $adb -s emulator-5554 shell am start -n it.costanzo.iptv/.MainActivity | Out-Null
            Write-Host "[watcher] installato e avviato"
        } else {
            Write-Host "[watcher] BUILD FALLITO:"
            Select-String -Path $log -Pattern "^e: |error:|FAILURE:" | Select-Object -Last 12 | ForEach-Object { $_.Line }
        }
        Pop-Location
    }
    Start-Sleep -Seconds 2
}
