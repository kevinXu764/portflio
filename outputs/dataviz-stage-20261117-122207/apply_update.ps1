[Console]::OutputEncoding=[Text.Encoding]::UTF8
$ProgressPreference='SilentlyContinue'
$ErrorActionPreference='Stop'
$site='C:\Users\Administrator\Desktop\徐自泉文件\学习文件\exp\card\branch2'
$stage=$PSScriptRoot
$backup=Join-Path (Split-Path -Parent $stage) ((Split-Path -Leaf $stage).Replace('dataviz-stage-','dataviz-backup-'))
if($env:COMPUTERNAME -ne 'WIN-BOG6EEAE2HG' -or $env:USERNAME -ne 'Administrator'){throw 'Remote identity mismatch'}
Set-Location -LiteralPath $site
$incoming=Join-Path $stage 'files'
Expand-Archive -LiteralPath (Join-Path $stage 'payload.zip') -DestinationPath $incoming
$manifest=Get-Content -LiteralPath (Join-Path $incoming 'payload.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$entries=@($manifest.PSObject.Properties)
if($entries.Count -ne 49){throw 'Unexpected update file count'}
foreach($entry in $entries){
 $destination=[IO.Path]::GetFullPath((Join-Path $site $entry.Name))
 if(-not $destination.StartsWith($site+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Destination outside website'}
 $source=Join-Path $incoming $entry.Name
 if((Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash.ToLower() -ne $entry.Value.after){throw "Staged hash mismatch: $($entry.Name)"}
 if($entry.Value.before){
  if(-not (Test-Path -LiteralPath $destination)){throw "Original missing: $($entry.Name)"}
  if((Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash.ToLower() -ne $entry.Value.before){throw "Original changed: $($entry.Name)"}
 }elseif(Test-Path -LiteralPath $destination){throw "New file already exists: $($entry.Name)"}
}
if(Test-Path -LiteralPath $backup){throw 'Backup directory already exists'}
New-Item -ItemType Directory -Path $backup | Out-Null
foreach($entry in $entries){
 if($entry.Value.before){
  $saved=Join-Path $backup $entry.Name
  New-Item -ItemType Directory -Path (Split-Path -Parent $saved) -Force | Out-Null
  Copy-Item -LiteralPath (Join-Path $site $entry.Name) -Destination $saved
 }
}
Copy-Item -LiteralPath (Join-Path $incoming 'payload.json') -Destination (Join-Path $backup 'update-manifest.json')
try{
 # Publish media and compiled detail before enabling its entry on the home page.
 $ordered=$entries | Sort-Object @{Expression={if($_.Name.StartsWith('cases/')){0}elseif($_.Name -eq 'assets/detail.bundle.js'){1}elseif($_.Name -eq 'works.js'){4}elseif($_.Name -eq 'index.html'){5}elseif($_.Name -eq 'SHA256SUMS.json'){6}else{2}}},Name
 foreach($entry in $ordered){
  $destination=Join-Path $site $entry.Name
  New-Item -ItemType Directory -Path (Split-Path -Parent $destination) -Force | Out-Null
  Copy-Item -LiteralPath (Join-Path $incoming $entry.Name) -Destination $destination -Force
 }
 foreach($file in @('works.js','assets/detail.bundle.js')){
  & node --check (Join-Path $site $file)
  if($LASTEXITCODE -ne 0){throw "Node syntax check failed: $file"}
 }
 $checksums=Get-Content -LiteralPath (Join-Path $site 'SHA256SUMS.json') -Raw -Encoding UTF8 | ConvertFrom-Json
 $verified=0
 foreach($entry in $checksums.PSObject.Properties){
  if((Get-FileHash -LiteralPath (Join-Path $site $entry.Name) -Algorithm SHA256).Hash.ToLower() -ne $entry.Value){throw "Delivered hash mismatch: $($entry.Name)"}
  $verified++
 }
 foreach($entry in $entries){
  if((Get-FileHash -LiteralPath (Join-Path $site $entry.Name) -Algorithm SHA256).Hash.ToLower() -ne $entry.Value.after){throw "Updated file hash mismatch: $($entry.Name)"}
 }
 @{updated=$entries.Count;verifiedWebsiteFiles=$verified;backup=$backup;site=$site;host=$env:COMPUTERNAME;syntax='passed'} | ConvertTo-Json -Compress
}catch{
 foreach($entry in $entries){
  $destination=Join-Path $site $entry.Name
  if($entry.Value.before){Copy-Item -LiteralPath (Join-Path $backup $entry.Name) -Destination $destination -Force}
  elseif(Test-Path -LiteralPath $destination){Remove-Item -LiteralPath $destination -Force}
 }
 throw
}
