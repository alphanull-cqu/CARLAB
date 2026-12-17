$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$engine=Join-Path $PSScriptRoot 'node.exe'
if (-not (Test-Path -LiteralPath $engine)) { $engine=(Get-Command node).Source }
Write-Host "CARLAB / 嘉陵杯    管理台仅在服务电脑使用，请先停止投屏。"
Write-Host "1  生成一班的个人参赛码"
Write-Host "2  生成教师试跑码"
Write-Host "3  查看教师已核验场次"
Write-Host "4  固定本期教师基准（只能选一次）"
$choice=Read-Host "输入数字"
if ($choice -eq '1' -or $choice -eq '2') {
  if ($choice -eq '1') {
    $team=Read-Host '班级简称'
    $namePrefix=Read-Host '匿名昵称前缀，例如 青松'
    $count=Read-Host '人数（1 到 500）'
    $rows=& $engine bin/league.cjs issue $team $namePrefix $count
  } else {
    $teacherName=Read-Host '教师昵称'
    $rows=& $engine bin/league.cjs teacher $teacherName
  }
  if ($LASTEXITCODE -ne 0) { throw '生成失败，请检查输入及重复昵称。' }
  $file=Join-Path $PSScriptRoot ('参赛码-'+[guid]::NewGuid().ToString('N').Substring(0,8)+'.txt')
  @('班级    昵称    密码（各列用制表符分隔）') + @($rows) | Set-Content -Encoding UTF8 -LiteralPath $file
  Write-Host "请逐人分发。不要发送整张表，分发后请妥善保管。文件位置 $file"
} elseif ($choice -eq '3') {
  & $engine bin/league.cjs candidates
} elseif ($choice -eq '4') {
  & $engine bin/league.cjs candidates
  $race=Read-Host '请粘贴教师场次号'
  if ((Read-Host '确认后本期不可更改，输入 YES 继续') -ceq 'YES') {
    & $engine bin/league.cjs select $race
  }
}
