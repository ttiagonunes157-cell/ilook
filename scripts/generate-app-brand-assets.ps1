Add-Type -AssemblyName System.Drawing

$navy = '#07163D'
$blue = '#1677FF'
$white = '#FFFFFF'

function New-Pen([string]$color, [float]$width) {
  $pen = [System.Drawing.Pen]::new([System.Drawing.ColorTranslator]::FromHtml($color), $width)
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  return $pen
}

function New-Canvas([int]$width, [int]$height, [bool]$transparent, [string]$background) {
  $bitmap = [System.Drawing.Bitmap]::new($width, $height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  if ($transparent) { $graphics.Clear([System.Drawing.Color]::Transparent) }
  else { $graphics.Clear([System.Drawing.ColorTranslator]::FromHtml($background)) }
  return @{ Bitmap = $bitmap; Graphics = $graphics }
}

function Draw-Hanger([System.Drawing.Graphics]$graphics, [int]$top, [int]$scale, [string]$color) {
  $pen = New-Pen $color ([float](48 * $scale / 1024))
  $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $path.AddLine(512, $top + 230, 512, $top + 155)
  $path.AddBezier(512, $top + 155, 512, $top + 95, 585, $top + 88, 610, $top + 137)
  $path.AddBezier(610, $top + 137, 637, $top + 192, 583, $top + 221, 552, $top + 195)
  $path.AddLine(512, $top + 230, 230, $top + 405)
  $path.AddLine(230, $top + 405, 794, $top + 405)
  $path.AddLine(794, $top + 405, 512, $top + 230)
  $graphics.DrawPath($pen, $path)
  $pen.Dispose()
  $path.Dispose()
}

function Draw-Scooter([System.Drawing.Graphics]$graphics, [int]$top, [string]$primary, [string]$accent) {
  $line = New-Pen $primary 44
  $thin = New-Pen $primary 30
  $accentBrush = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($accent))
  $whiteBrush = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($primary))
  $graphics.DrawEllipse($line, 230, $top + 390, 160, 160)
  $graphics.DrawEllipse($line, 650, $top + 390, 160, 160)
  $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $path.AddLine(370, $top + 465, 410, $top + 330)
  $path.AddLine(410, $top + 330, 545, $top + 330)
  $path.AddLine(545, $top + 330, 635, $top + 395)
  $path.AddLine(635, $top + 395, 710, $top + 430)
  $path.AddLine(710, $top + 430, 745, $top + 465)
  $graphics.DrawPath($line, $path)
  $path.Dispose()
  $graphics.DrawLine($thin, 395, $top + 310, 505, $top + 310)
  $graphics.DrawLine($thin, 620, $top + 390, 665, $top + 250)
  $graphics.DrawLine($thin, 650, $top + 250, 730, $top + 250)
  $graphics.FillRectangle($accentBrush, 398, $top + 95, 236, 155)
  $graphics.DrawRectangle($thin, 398, $top + 95, 236, 155)
  $graphics.DrawLine($thin, 398, $top + 170, 634, $top + 170)
  $graphics.FillEllipse($whiteBrush, 485, $top + 370, 52, 52)
  $line.Dispose(); $thin.Dispose(); $accentBrush.Dispose(); $whiteBrush.Dispose()
}

function Draw-Wordmark([System.Drawing.Graphics]$graphics, [int]$width, [int]$y, [int]$fontSize, [string]$tagline) {
  $font = [System.Drawing.Font]::new('Segoe UI', [float]$fontSize, [System.Drawing.FontStyle]::Bold -bor [System.Drawing.FontStyle]::Italic, [System.Drawing.GraphicsUnit]::Pixel)
  $blueBrush = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($blue))
  $whiteBrush = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($white))
  $iSize = $graphics.MeasureString('i', $font)
  $lookSize = $graphics.MeasureString('Look', $font)
  $x = ($width - $iSize.Width - $lookSize.Width) / 2
  $graphics.DrawString('i', $font, $blueBrush, $x, [float]$y)
  $graphics.DrawString('Look', $font, $whiteBrush, ($x + $iSize.Width - 6), [float]$y)
  $font.Dispose(); $blueBrush.Dispose(); $whiteBrush.Dispose()

  $tagFont = [System.Drawing.Font]::new('Segoe UI', 45, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  $tagBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(225, 230, 239))
  $format = [System.Drawing.StringFormat]::new()
  $format.Alignment = [System.Drawing.StringAlignment]::Center
  $graphics.DrawString($tagline, $tagFont, $tagBrush, [System.Drawing.RectangleF]::new(0, ($y + $fontSize + 20), $width, 80), $format)
  $accentPen = New-Pen $blue 12
  $graphics.DrawArc($accentPen, ($width / 2 - 170), ($y + $fontSize + 100), 340, 55, 195, 150)
  $accentPen.Dispose(); $tagFont.Dispose(); $tagBrush.Dispose(); $format.Dispose()
}

function Save-AppAssets([string]$appDir, [string]$kind, [string]$tagline) {
  $assets = Join-Path $appDir 'assets'
  New-Item -ItemType Directory -Path $assets -Force | Out-Null

  foreach ($variant in @('icon', 'adaptive-icon', 'monochrome-icon', 'splash-icon')) {
    $transparent = $variant -ne 'icon'
    $canvas = New-Canvas 1024 1024 $transparent $navy
    $g = $canvas.Graphics
    if ($kind -eq 'buyer') {
      if ($variant -eq 'splash-icon') {
        Draw-Wordmark $g 1024 370 175 $tagline
      } else {
        Draw-Hanger $g 125 1024 $white
        if ($variant -eq 'icon') { Draw-Wordmark $g 1024 650 122 'MODA AO SEU ALCANCE' }
      }
    } else {
      if ($variant -eq 'splash-icon') {
        Draw-Wordmark $g 1024 370 175 'ENTREGADOR'
      } else {
        $offset = 190
        if ($variant -eq 'icon') { $offset = 135 }
        Draw-Scooter $g $offset $white $blue
        if ($variant -eq 'icon') { Draw-Wordmark $g 1024 730 116 'ENTREGADOR' }
      }
    }

    $file = switch ($variant) {
      'icon' { 'icon.png' }
      'adaptive-icon' { 'adaptive-icon.png' }
      'monochrome-icon' { 'monochrome-icon.png' }
      'splash-icon' { 'splash-icon.png' }
    }
    $path = Join-Path $assets $file
    $canvas.Bitmap.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $canvas.Bitmap.Dispose()
  }
}

Save-AppAssets (Join-Path $PSScriptRoot '..\apps\ilook') 'buyer' 'MODA AO SEU ALCANCE'
Save-AppAssets (Join-Path $PSScriptRoot '..\apps\entregador') 'courier' 'ENTREGADOR'
Write-Output 'Assets Expo criados: apps/ilook/assets e apps/entregador/assets'
