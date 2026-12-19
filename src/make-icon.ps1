# Draws src\icon.ico: a ring with a short stroke, in the two Quillion colors.
Add-Type -AssemblyName System.Drawing
$sizes = 16,24,32,48,64,128,256
$pngs = foreach ($s in $sizes) {
  $b = New-Object Drawing.Bitmap $s,$s; $g = [Drawing.Graphics]::FromImage($b); $g.SmoothingMode = 'AntiAlias'
  $p = New-Object Drawing.Drawing2D.GraphicsPath; $d = $s*.46; $m = $s-1
  $p.AddArc(0,0,$d,$d,180,90); $p.AddArc($m-$d,0,$d,$d,270,90); $p.AddArc($m-$d,$m-$d,$d,$d,0,90); $p.AddArc(0,$m-$d,$d,$d,90,90); $p.CloseFigure()
  $g.FillPath((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(16,19,23))), $p)
  $pen = New-Object Drawing.Pen ([Drawing.Color]::FromArgb(108,182,255)), ($s*.105); $pen.StartCap='Round'; $pen.EndCap='Round'
  $g.DrawEllipse($pen, [single]($s*.25), [single]($s*.24), [single]($s*.48), [single]($s*.48))
  $g.DrawLine($pen, [single]($s*.58), [single]($s*.60), [single]($s*.76), [single]($s*.78))
  $ms = New-Object IO.MemoryStream; $b.Save($ms,'Png'); ,$ms.ToArray()
}
$out = New-Object IO.MemoryStream; $w = New-Object IO.BinaryWriter $out
$w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$sizes.Count); $at = 6 + 16*$sizes.Count
for ($i=0; $i -lt $sizes.Count; $i++) { $z = $sizes[$i] % 256
  $w.Write([byte]$z); $w.Write([byte]$z); $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$pngs[$i].Length); $w.Write([uint32]$at); $at += $pngs[$i].Length }
foreach ($p in $pngs) { $w.Write($p) }
[IO.File]::WriteAllBytes("$PSScriptRoot\icon.ico", $out.ToArray())
