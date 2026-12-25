Add-Type -AssemblyName System.Drawing
foreach($prefix in '','s'){
 $bmp=New-Object System.Drawing.Bitmap 1540,876
 $g=[System.Drawing.Graphics]::FromImage($bmp)
 $g.Clear([System.Drawing.Color]::FromArgb(10,14,20))
 $font=New-Object System.Drawing.Font 'Segoe UI',11
 foreach($j in 0..5){
 $y=$j*146
 $g.DrawString(@('01    ROOK COMPACT','02    VAELI','03    KHAR DOMINION','04    NOCTURNE','05    SABLE RUN','06    ORISON')[$j],$font,[System.Drawing.Brushes]::LightSteelBlue,5,$y)
 foreach($k in 0..6){
 $n=7*$j+$k
 $im=[System.Drawing.Image]::FromFile((Resolve-Path "plates/$prefix$n.png"))
 $g.DrawImage($im,220*$k,$y+22,218,123)
 $im.Dispose()
 }}
 $bmp.Save("$((Get-Location).Path)/$($prefix)Roster.png");$g.Dispose();$bmp.Dispose()
}

