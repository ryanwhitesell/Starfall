Add-Type -AssemblyName System.Drawing
foreach($prefix in '','s'){
 $bmp=New-Object System.Drawing.Bitmap 1540,876
 $g=[System.Drawing.Graphics]::FromImage($bmp)
 $g.Clear([System.Drawing.Color]::FromArgb(10,14,20))
 $font=New-Object System.Drawing.Font 'Segoe UI',11
 foreach($j in 0..5){
 $y=$j*146
 $g.DrawString(@('01    THE LOCKOUT','02    VELLUM','03    THE BLIGHT','04    THE OMISSION','05    FAR RELAY','06    THE MOLT')[$j],$font,[System.Drawing.Brushes]::LightSteelBlue,5,$y)
 foreach($k in 0..6){
 $n=7*$j+$k
 $im=[System.Drawing.Image]::FromFile((Resolve-Path "plates/$prefix$n.png"))
 $g.DrawImage($im,220*$k,$y+22,218,123)
 $im.Dispose()
 }}
 $bmp.Save("$((Get-Location).Path)/$($prefix)Roster.png");$g.Dispose();$bmp.Dispose()
}
