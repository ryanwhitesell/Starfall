Add-Type -AssemblyName System.Drawing
$names=@(Get-Content ships.txt)+@(Get-Content enemies.txt)
function Write-FleetSheet($start,$out,$titles){
$bmp=New-Object System.Drawing.Bitmap 1470,1570
$g=[System.Drawing.Graphics]::FromImage($bmp)
$g.Clear([System.Drawing.Color]::FromArgb(8,15,24))
$font=New-Object System.Drawing.Font 'Segoe UI',13
foreach($j in 0,1,2){
$x=$j*490
$g.DrawString($titles[$j],$font,[System.Drawing.Brushes]::LightSteelBlue,$x+22,16)
foreach($i in 0..5){
$n=$start+$j*6+$i
$im=[System.Drawing.Image]::FromFile((Resolve-Path "../inspect/$n.png"))
$y=52+$i*252
$g.DrawImage($im,$x+2,$y,486,240)
$g.DrawString(($names[$n-3] -split '\|')[0],$font,[System.Drawing.Brushes]::White,$x+15,$y+210)
$im.Dispose()
}}
$bmp.Save("$((Get-Location).Path)/$out.png");$g.Dispose();$bmp.Dispose()
}
Write-FleetSheet 3 Fleet @('LUMEN CONCORD','HOLLOW DOMINION','RUSTFANG CORSAIRS')
Write-FleetSheet 21 Enemy-Fleet @('GLASS REVENANTS','ABYSSAL BROOD','IRON VOTARIES')
