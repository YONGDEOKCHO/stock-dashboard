# Windows 작업 스케줄러에 "매일 07:00 데이터 갱신" 작업을 등록합니다.
# 실행: PowerShell 에서  powershell -ExecutionPolicy Bypass -File scripts\register-task.ps1
# 삭제: Unregister-ScheduledTask -TaskName "StockDashboardUpdate" -Confirm:$false

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node).Source
$script = Join-Path $root 'scripts\update.mjs'
$log = Join-Path $root 'update.log'

$action = New-ScheduledTaskAction -Execute 'cmd.exe' `
  -Argument "/c `"`"$node`" `"$script`" >> `"$log`" 2>&1`"" `
  -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Daily -At 7:00am
# StartWhenAvailable: 07:00에 PC가 꺼져 있었으면 켜진 직후 실행
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 20)

Register-ScheduledTask -TaskName 'StockDashboardUpdate' -Action $action -Trigger $trigger -Settings $settings `
  -Description '모닝 마켓 대시보드 데이터 갱신 (매일 07:00)' -Force | Out-Null

Write-Host "등록 완료: 매일 07:00 에 $script 실행 (로그: $log)"
Get-ScheduledTask -TaskName 'StockDashboardUpdate' | Get-ScheduledTaskInfo | Select-Object NextRunTime
