# Lets the automation start with Windows, without a signed-in user. Run it once in an elevated PowerShell, after install-automation.ps1.
#
#   start-with-windows.ps1            prove the logins first, then change the three tasks
#   start-with-windows.ps1 -WhatIf    print what it would do, and change nothing
#   start-with-windows.ps1 -Remove    the tasks need your sign-in again, and the copy of the login is deleted
#
# Windows opens its store for passwords only for a signed-in user. So the GitHub login of gh is copied to the user variable
# SUDOKU_GH_TOKEN. The variable is not encrypted: a program that runs as you can read it. Your Windows password is not stored.
# After "gh auth login" with a new login, run this again. The notices keep running in your session, because they need a screen.
param(
    [switch]$Remove,
    [switch]$WhatIf,
    [int]$CheckSeconds = 300
)

$ErrorActionPreference = 'Stop'
$live = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$release = Join-Path (Split-Path $live -Parent) 'sudoku-release'
$tokenName = 'SUDOKU_GH_TOKEN'
$names = 'Sudoku - live folder sync', 'Sudoku - fixing agent', 'Sudoku - go live'
$checkTask = 'Sudoku - login check'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$elevated = ([Security.Principal.WindowsPrincipal]$identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$logon = if ($Remove) { 'Interactive' } else { 'S4U' }
$principal = New-ScheduledTaskPrincipal -UserId $identity.Name -LogonType $logon -RunLevel Limited

function Step([string]$Text, [scriptblock]$Action) {
    if ($WhatIf) { Write-Output "Would: $Text" } else { & $Action; Write-Output "Done: $Text" }
}

function Get-Folder {
    $scheduler = New-Object -ComObject Schedule.Service
    $scheduler.Connect()
    $scheduler.GetFolder('\')
}

function Grant-Control([string]$Name) {
    # An administrator writes the task. Without this the tools could not start it, and you could not switch it off.
    $task = (Get-Folder).GetTask($Name)
    $rights = $task.GetSecurityDescriptor(4)
    $grant = "(A;;FA;;;$($identity.User.Value))"
    if (-not $rights.Contains($grant)) { $task.SetSecurityDescriptor($rights + $grant, 0) }
}

function Test-Login([string]$Text, [string]$Script, [string]$Arguments) {
    # The same way as the tasks will run: without a signed-in user.
    $action = New-ScheduledTaskAction -Execute $pythonw -Argument "-I -B `"$Script`" $Arguments" -WorkingDirectory $live
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Seconds $CheckSeconds)
    Register-ScheduledTask -TaskName $checkTask -Action $action -Settings $settings -Principal $principal -Force | Out-Null
    try {
        Start-ScheduledTask -TaskName $checkTask -TaskPath '\'
        $end = (Get-Date).AddSeconds($CheckSeconds)
        do {
            Start-Sleep -Seconds 2
            $result = (Get-ScheduledTaskInfo -TaskName $checkTask -TaskPath '\').LastTaskResult
            # 267009 is running, 267011 has not run yet, 267045 is queued.
        } while ($result -in 267009, 267011, 267045 -and (Get-Date) -lt $end)
        if ($result) { throw "$Text does not work without a signed-in user (result $result). The reason is in $release\automation.log." }
    }
    finally {
        Unregister-ScheduledTask -TaskName $checkTask -TaskPath '\' -Confirm:$false -ErrorAction SilentlyContinue
    }
}

function Set-Start([string]$Name) {
    $task = Get-ScheduledTask -TaskName $Name -TaskPath '\'
    $repeats = @($task.Triggers | Where-Object { $_.CimClass.CimClassName -eq 'MSFT_TaskTimeTrigger' })
    $start = if ($Remove) { New-ScheduledTaskTrigger -AtLogOn -User $identity.Name } else { New-ScheduledTaskTrigger -AtStartup }
    Set-ScheduledTask -TaskName $Name -TaskPath '\' -Principal $principal -Trigger (@($start) + $repeats) | Out-Null
    Grant-Control $Name
}

$found = @($names | ForEach-Object { Get-ScheduledTask -TaskName $_ -TaskPath '\' -ErrorAction SilentlyContinue })
$problems = @()
# On the way back a task may be gone already, and the copy of the login has to go all the same.
if (-not $elevated -and ($found.Count -or -not $Remove)) { $problems += 'this PowerShell is not elevated, and only an administrator can change how the tasks start' }
if (-not $Remove) { $problems += @($names | Where-Object { $found.TaskName -notcontains $_ } | ForEach-Object { "there is no task '$_'; run install-automation.ps1 first" }) }
$problems += @($found | Where-Object { ($_.Principal.UserId -split '\\')[-1] -ne ($identity.Name -split '\\')[-1] } | ForEach-Object { "'$($_.TaskName)' belongs to another user; run this as that user" })
if ($problems.Count) {
    if (-not $WhatIf) { throw "Nothing was changed, because $($problems -join '; ')." }
    foreach ($problem in $problems) { Write-Output "In the way: $problem" }
}

if ($Remove) {
    foreach ($task in $found) { Step "let '$($task.TaskName)' start with your sign-in" { Set-Start $task.TaskName } }
    Step "delete the user variable $tokenName" { [Environment]::SetEnvironmentVariable($tokenName, $null, 'User') }
    return
}

$pythonw = if ($found.Count) { $found[0].Actions[0].Execute } else { 'pythonw.exe' }
$gh = (Get-Command gh.exe -ErrorAction SilentlyContinue).Source
if (-not $gh) { $gh = Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe' }
$goLive = Join-Path $release 'tools\go_live.py'
$before = [Environment]::GetEnvironmentVariable($tokenName, 'User')
$rights = @{}
foreach ($task in $found) { $rights[$task.TaskName] = (Get-Folder).GetTask($task.TaskName).GetSecurityDescriptor(4) }

try {
    Step "copy the GitHub login of gh to the user variable $tokenName (its value is never shown)" {
        $token = & $gh auth token --hostname github.com
        if ($LASTEXITCODE -or -not $token) { throw 'gh is not signed in. Run: gh auth login.' }
        [Environment]::SetEnvironmentVariable($tokenName, "$token".Trim(), 'User')
        Remove-Variable token
    }
    Step "prove the GitHub login in the task '$checkTask', which runs without a signed-in user and is deleted again" {
        Test-Login 'The GitHub login' (Join-Path $live 'tools\automation\auto_sync.py') '--check-login'
    }
    Step "prove the login at Cloudflare in the same way" {
        Test-Login 'The login at Cloudflare' $goLive "--live `"$live`" --home `"$release`" --check-login --wait-minutes 4"
    }
    foreach ($name in $names) { Step "let '$name' start with Windows, without a signed-in user" { Set-Start $name } }
}
catch {
    if ($WhatIf) { throw }
    $reason, $left = "$_", @()
    [Environment]::SetEnvironmentVariable($tokenName, $before, 'User')
    foreach ($task in $found) {
        try {
            Set-ScheduledTask -TaskName $task.TaskName -TaskPath '\' -Principal $task.Principal -Trigger $task.Triggers | Out-Null
            (Get-Folder).GetTask($task.TaskName).SetSecurityDescriptor($rights[$task.TaskName], 0)
        }
        catch { $left += "'$($task.TaskName)' ($_)" }
    }
    if ($left.Count) { throw "$reason These tasks could not be brought back: $($left -join ', '). Run install-automation.ps1." }
    throw "$reason Everything is as it was before."
}
