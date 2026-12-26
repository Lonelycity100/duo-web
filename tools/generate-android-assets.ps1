# 生成 Android 图标与启动图（多分宝破解）
# 仅在需要重新生成图片资源时运行：pwsh tools/generate-android-assets.ps1
param(
    [string]$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$resDir = Join-Path $ProjectRoot 'android\app\src\main\res'
$fontName = 'Microsoft YaHei UI'

function New-BrandBrush([single]$x, [single]$y, [single]$w, [single]$h, [single]$angle = 45) {
    $rect = New-Object System.Drawing.RectangleF $x, $y, $w, $h
    return New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        $rect,
        [System.Drawing.Color]::FromArgb(255, 68, 80, 203),
        [System.Drawing.Color]::FromArgb(255, 128, 96, 255),
        $angle
    )
}

function New-RoundedPath([single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $r * 2
    $path.AddArc($x, $y, $d, $d, 180, 90)
    $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
    $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
    $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
    $path.CloseFigure()
    return $path
}

function Add-CenteredGlyph($path, [string]$text, [single]$cx, [single]$cy, [single]$emPx, [System.Drawing.FontStyle]$style = [System.Drawing.FontStyle]::Bold) {
    $family = New-Object System.Drawing.FontFamily($fontName)
    $sf = New-Object System.Drawing.StringFormat
    $tmp = New-Object System.Drawing.Drawing2D.GraphicsPath
    $tmp.AddString($text, $family, [int]$style, $emPx, (New-Object System.Drawing.PointF(0, 0)), $sf)
    $b = $tmp.GetBounds()
    $m = New-Object System.Drawing.Drawing2D.Matrix
    $m.Translate($cx - ($b.X + $b.Width / 2), $cy - ($b.Y + $b.Height / 2))
    $tmp.Transform($m)
    $path.AddPath($tmp, $false)
    $tmp.Dispose()
    $m.Dispose()
    $sf.Dispose()
    $family.Dispose()
}

function New-Canvas([int]$w, [int]$h) {
    $bmp = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    return @{ Bitmap = $bmp; Graphics = $g }
}

function Save-Png($bmp, [string]$targetPath) {
    $tmp = "$targetPath.tmp.png"
    $bmp.Save($tmp, [System.Drawing.Imaging.ImageFormat]::Png)
    Move-Item -LiteralPath $tmp -Destination $targetPath -Force
}

function New-LegacyIcon([int]$size, [bool]$round) {
    $c = New-Canvas $size $size
    $g = $c.Graphics
    $bmp = $c.Bitmap
    $g.Clear([System.Drawing.Color]::Transparent)

    $pad = [single]($size * 0.02)
    $box = [single]($size - $pad * 2)
    $brush = New-BrandBrush 0 0 $size $size 45
    if ($round) {
        $g.FillEllipse($brush, $pad, $pad, $box, $box)
    } else {
        $shape = New-RoundedPath $pad $pad $box $box ([single]($size * 0.24))
        $g.FillPath($brush, $shape)
        $shape.Dispose()
    }
    $brush.Dispose()

    $glyph = New-Object System.Drawing.Drawing2D.GraphicsPath
    Add-CenteredGlyph $glyph '多' ([single]($size / 2)) ([single]($size / 2 + $size * 0.005)) ([single]($size * 0.64))
    $g.FillPath([System.Drawing.Brushes]::White, $glyph)
    $glyph.Dispose()

    $g.Dispose()
    return $bmp
}

function New-ForegroundIcon([int]$size) {
    $c = New-Canvas $size $size
    $g = $c.Graphics
    $bmp = $c.Bitmap
    $g.Clear([System.Drawing.Color]::Transparent)

    $glyph = New-Object System.Drawing.Drawing2D.GraphicsPath
    Add-CenteredGlyph $glyph '多' ([single]($size / 2)) ([single]($size / 2)) ([single]($size * 0.44))
    $g.FillPath([System.Drawing.Brushes]::White, $glyph)
    $glyph.Dispose()

    $g.Dispose()
    return $bmp
}

function New-SplashImage([int]$w, [int]$h) {
    $c = New-Canvas $w $h
    $g = $c.Graphics
    $bmp = $c.Bitmap
    $min = [single][Math]::Min($w, $h)

    $bg = New-BrandBrush 0 0 $w $h 55
    $g.FillRectangle($bg, 0, 0, $w, $h)
    $bg.Dispose()

    $glow1 = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(20, 255, 255, 255))
    $g.FillEllipse($glow1, [single]($w * 0.62), [single](-$min * 0.22), [single]($min * 0.85), [single]($min * 0.85))
    $g.FillEllipse($glow1, [single](-$min * 0.28), [single]($h * 0.72), [single]($min * 0.95), [single]($min * 0.95))
    $glow1.Dispose()

    $cx = [single]($w / 2)
    $cy = [single]($h * 0.43)
    $side = [single]($min * 0.25)
    $radius = [single]($side * 0.28)

    $shadow = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(38, 20, 24, 74))
    $shadowPath = New-RoundedPath ($cx - $side / 2) ($cy - $side / 2 + $min * 0.018) $side $side $radius
    $g.FillPath($shadow, $shadowPath)
    $shadowPath.Dispose()
    $shadow.Dispose()

    $plate = New-RoundedPath ($cx - $side / 2) ($cy - $side / 2) $side $side $radius
    $g.FillPath([System.Drawing.Brushes]::White, $plate)
    $plate.Dispose()

    $glyph = New-Object System.Drawing.Drawing2D.GraphicsPath
    Add-CenteredGlyph $glyph '多' $cx ([single]($cy + $side * 0.004)) ([single]($side * 0.66))
    $textBrush = New-BrandBrush ($cx - $side / 2) ($cy - $side / 2) $side $side 45
    $g.FillPath($textBrush, $glyph)
    $textBrush.Dispose()
    $glyph.Dispose()

    $titlePath = New-Object System.Drawing.Drawing2D.GraphicsPath
    Add-CenteredGlyph $titlePath '多分宝破解' $cx ([single]($cy + $side * 0.5 + $min * 0.1)) ([single]($min * 0.066))
    $g.FillPath([System.Drawing.Brushes]::White, $titlePath)
    $titlePath.Dispose()

    $subBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(205, 255, 255, 255))
    $subPath = New-Object System.Drawing.Drawing2D.GraphicsPath
    Add-CenteredGlyph $subPath '成绩 · 排名 · 趋势 · 分数分布' $cx ([single]($cy + $side * 0.5 + $min * 0.175)) ([single]($min * 0.03)) ([System.Drawing.FontStyle]::Regular)
    $g.FillPath($subBrush, $subPath)
    $subPath.Dispose()
    $subBrush.Dispose()

    $g.Dispose()
    return $bmp
}

function Get-PngSize([string]$path) {
    $bytes = [System.IO.File]::ReadAllBytes($path)
    $w = ([int]$bytes[16] -shl 24) -bor ([int]$bytes[17] -shl 16) -bor ([int]$bytes[18] -shl 8) -bor [int]$bytes[19]
    $h = ([int]$bytes[20] -shl 24) -bor ([int]$bytes[21] -shl 16) -bor ([int]$bytes[22] -shl 8) -bor [int]$bytes[23]
    return @($w, $h)
}

# ---- 启动图标 ----
$densities = @(
    @{ Dir = 'mipmap-mdpi'; Icon = 48; Fg = 108 },
    @{ Dir = 'mipmap-hdpi'; Icon = 72; Fg = 162 },
    @{ Dir = 'mipmap-xhdpi'; Icon = 96; Fg = 216 },
    @{ Dir = 'mipmap-xxhdpi'; Icon = 144; Fg = 324 },
    @{ Dir = 'mipmap-xxxhdpi'; Icon = 192; Fg = 432 }
)

foreach ($d in $densities) {
    $dir = Join-Path $resDir $d.Dir
    New-Item -ItemType Directory -Force -Path $dir | Out-Null

    $icon = New-LegacyIcon $d.Icon $false
    Save-Png $icon (Join-Path $dir 'ic_launcher.png')
    $icon.Dispose()

    $round = New-LegacyIcon $d.Icon $true
    Save-Png $round (Join-Path $dir 'ic_launcher_round.png')
    $round.Dispose()

    $fg = New-ForegroundIcon $d.Fg
    Save-Png $fg (Join-Path $dir 'ic_launcher_foreground.png')
    $fg.Dispose()
    Write-Host "icon $($d.Dir): $($d.Icon)px / foreground $($d.Fg)px"
}

# ---- 启动图（沿用现有 splash.png 的尺寸与目录）----
$splashFiles = Get-ChildItem -Path $resDir -Recurse -Filter 'splash.png' -File
foreach ($file in $splashFiles) {
    $size = Get-PngSize $file.FullName
    $splash = New-SplashImage $size[0] $size[1]
    Save-Png $splash $file.FullName
    $splash.Dispose()
    Write-Host "splash $($file.Directory.Name): $($size[0])x$($size[1])"
}

Write-Host 'Android 图标与启动图已生成。'
