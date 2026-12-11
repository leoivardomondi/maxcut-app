Add-Type -AssemblyName System.Drawing
$pngPath = 'C:\Users\ADMIN\.gemini\antigravity\scratch\maxcut-app\public\favicon.png'
$icoPath = 'C:\Users\ADMIN\.gemini\antigravity\scratch\maxcut-app\public\maxcut.ico'

$img = [System.Drawing.Bitmap]::FromFile($pngPath)
$resized = New-Object System.Drawing.Bitmap $img, (New-Object System.Drawing.Size 64, 64)
$hIcon = $resized.GetHicon()
$icon = [System.Drawing.Icon]::FromHandle($hIcon)
$fs = New-Object System.IO.FileStream $icoPath, ([System.IO.FileMode]::Create)
$icon.Save($fs)
$fs.Close()
$icon.Dispose()
$resized.Dispose()
$img.Dispose()
Write-Host "ICO created at $icoPath"
