# Registers the four tasks of the automation for the signed-in user. It needs no administrator.
#
#   install-automation.ps1            put the go-live tool into the release folder and register the tasks
#   install-automation.ps1 -WhatIf    print what it would do, and change nothing
#   install-automation.ps1 -Remove    take the tasks away, and the copy of the GitHub login; the release folder stays
#
# Run it again at any time: it brings everything to the state of the newest tested version. Tasks that start with Windows
# (start-with-windows.ps1) keep that. To change those it needs an administrator, and says so.
param(
    [switch]$Remove,
    [switch]$WhatIf,
    [int]$WaitMinutes = 30
)

$ErrorActionPreference = 'Stop'
$live = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$parent = Split-Path $live -Parent
$release = Join-Path $parent 'sudoku-release'
$tools = Join-Path $live 'tools\automation'
$origin = 'https://github.com/itom123/SUDOKU.git'
$tokenName = 'SUDOKU_GH_TOKEN'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$elevated = ([Security.Principal.WindowsPrincipal]$identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

$tasks = @(
    @{ Name = 'Sudoku - live folder sync'; Script = "$tools\auto_sync.py"; Arguments = ''; Folder = $live; Minutes = 2; Limit = 15
       Text = 'Saves the live folder on GitHub, takes tested changes into it, and moves main to tested commits.' }
    @{ Name = 'Sudoku - fixing agent'; Script = "$tools\issues.py"; Arguments = 'work'; Folder = $live; Minutes = 5; Limit = 70
       Text = 'Repairs red branches, pull requests and issues, one step a run.' }
    @{ Name = 'Sudoku - go live'; Script = "$release\guard\tool_guard.py"; Arguments = ''; Folder = $release; Minutes = 2; Limit = 180
       Text = 'Takes tested commits of main live, checks the site, and goes back when a version does not work.' }
    @{ Name = 'Sudoku - notices'; Script = "$tools\notices.py"; Arguments = ''; Folder = $live; Minutes = 2; Limit = 5
       Text = 'Shows the notices of the automation while you are signed in.' }
)

function Step([string]$Text, [scriptblock]$Action) {
    if ($WhatIf) { Write-Output "Would: $Text" } else { & $Action; Write-Output "Done: $Text" }
}

function Find-Python {
    # The file in WindowsApps only opens the Store. Tasks that run without a signed-in user cannot use it at all.
    $ErrorActionPreference = 'Continue'
    $found = @(Get-Command python.exe -All -ErrorAction SilentlyContinue | ForEach-Object { $_.Source })
    if (Get-Command py.exe -ErrorAction SilentlyContinue) { $found += "$(& py.exe -3 -c 'import sys; print(sys.executable)' 2>$null)" }
    foreach ($path in $found) {
        if (-not $path -or $path -like '*\WindowsApps\*' -or -not (Test-Path -LiteralPath (Join-Path (Split-Path $path) 'pythonw.exe'))) { continue }
        & $path -I -c 'import sys; sys.exit(sys.version_info < (3, 13) or sys.prefix != sys.base_prefix)'
        if (-not $LASTEXITCODE) { return $path }
    }
    throw 'Python 3.13 or newer was not found (not from the Store, and no virtual environment).'
}

function Get-Problems {
    foreach ($path in @('wrangler.jsonc', 'package.json') + @('auto_sync', 'issues', 'go_live', 'tool_guard', 'notices' | ForEach-Object { "tools\automation\$_.py" })) {
        if (-not (Test-Path -LiteralPath (Join-Path $live $path))) { "$path is missing" }
    }
    $package = Join-Path $live 'package.json'
    if ((Test-Path -LiteralPath $package) -and (Get-Content -LiteralPath $package -Raw | ConvertFrom-Json).name -ne 'ag-sudoku') { 'package.json belongs to another project' }
    if ((Split-Path $parent -Leaf) -in 'sudoku-agent-work', 'sudoku-release' -or $live -like "*\sudoku-agent-work\*" -or $live -like "*\sudoku-release\*") { 'this is a copy that a tool works in, and not the live folder' }
    if (-not (Test-Path -LiteralPath (Join-Path $live '.git') -PathType Container)) { 'this is no git checkout of its own'; return }
    $ErrorActionPreference = 'Continue'
    if ("$(& git -C $live symbolic-ref --quiet --short HEAD 2>$null)" -ne 'live') { 'the folder is not on the branch live' }
    if ("$(& git -C $live remote get-url origin 2>$null)" -ne $origin) { "origin is not $origin" }
}

function Get-Task([string]$Name) {
    Get-ScheduledTask -TaskName $Name -TaskPath '\' -ErrorAction SilentlyContinue
}

function Grant-Control([string]$Name) {
    # A task that an administrator has written can otherwise not be started by the tools, nor switched off by its user.
    $scheduler = New-Object -ComObject Schedule.Service
    $scheduler.Connect()
    $task = $scheduler.GetFolder('\').GetTask($Name)
    $rights = $task.GetSecurityDescriptor(4)
    $grant = "(A;;FA;;;$($identity.User.Value))"
    if (-not $rights.Contains($grant)) { $task.SetSecurityDescriptor($rights + $grant, 0) }
}

function Register-Task($Task, [bool]$WithWindows) {
    $line = "-I -B `"$($Task.Script)`" $($Task.Arguments)".Trim()
    $action = New-ScheduledTaskAction -Execute $pythonw -Argument $line -WorkingDirectory $Task.Folder
    $start = if ($WithWindows) { New-ScheduledTaskTrigger -AtStartup } else { New-ScheduledTaskTrigger -AtLogOn -User $identity.Name }
    $repeat = New-ScheduledTaskTrigger -Once -At ((Get-Date).AddMinutes(1)) -RepetitionInterval (New-TimeSpan -Minutes $Task.Minutes)
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes $Task.Limit)
    $principal = New-ScheduledTaskPrincipal -UserId $identity.Name -LogonType $(if ($WithWindows) { 'S4U' } else { 'Interactive' }) -RunLevel Limited
    Register-ScheduledTask -TaskName $Task.Name -Action $action -Trigger @($start, $repeat) -Settings $settings -Principal $principal -Description $Task.Text -Force | Out-Null
    if ($WithWindows) { Grant-Control $Task.Name }
}

function Invoke-GoLive([string]$Path, [string[]]$Arguments) {
    & $python -I -B $Path --live $live --home $release @Arguments | Out-Host
    return $LASTEXITCODE
}

$python = Find-Python
$pythonw = Join-Path (Split-Path $python) 'pythonw.exe'
$withWindows = @($tasks | Where-Object { (Get-Task $_.Name).Principal.LogonType -eq 'S4U' } | ForEach-Object { $_.Name })
if ($withWindows.Count -and -not $elevated -and -not $WhatIf) {
    throw 'These tasks start with Windows, so only an administrator can change them. Run this from an elevated PowerShell. Nothing was changed.'
}

if ($Remove) {
    $installed = Join-Path $release 'tools\go_live.py'
    if (Test-Path -LiteralPath $installed) {
        Step "switch going live off, after waiting up to $WaitMinutes minutes for a run in progress" {
            if (Invoke-GoLive $installed @('--mode', 'off', '--wait-minutes', "$WaitMinutes")) { throw 'A run is still in progress. Nothing was changed; try again later.' }
        }
    }
    foreach ($task in $tasks) {
        if (Get-Task $task.Name) { Step "remove the task '$($task.Name)'" { Unregister-ScheduledTask -TaskName $task.Name -TaskPath '\' -Confirm:$false } }
        else { Write-Output "There is no task '$($task.Name)'" }
    }
    # start-with-windows.ps1 has put it there for these tasks. It is not encrypted.
    if ([Environment]::GetEnvironmentVariable($tokenName, 'User')) {
        Step "delete the user variable $tokenName, the copy of the GitHub login" { [Environment]::SetEnvironmentVariable($tokenName, $null, 'User') }
    }
    Write-Output "$release stays. The site goes on with the version that is live."
    return
}

$problems = @(Get-Problems)
if ($problems.Count) {
    if (-not $WhatIf) { throw "Not installed, because $($problems -join '; ')." }
    foreach ($problem in $problems) { Write-Output "In the way: $problem" }
}

Step "put the go-live tool of the newest tested commit of main into $release (go_live.py --prepare)" {
    if (Invoke-GoLive "$tools\go_live.py" @('--prepare', '--wait-minutes', "$WaitMinutes")) { throw 'Not installed. No task was changed.' }
}
foreach ($task in $tasks) {
    $boot = $withWindows -contains $task.Name
    $when = if ($boot) { 'when Windows starts' } else { 'at your sign-in' }
    $verb = if (Get-Task $task.Name) { 'renew' } else { 'register' }
    $command = "`"$pythonw`" -I -B `"$($task.Script)`" $($task.Arguments)".Trim()
    Step "$verb the task '$($task.Name)': $when and every $($task.Minutes) minutes, $command" { Register-Task $task $boot }
}
if (-not $WhatIf) { Invoke-GoLive (Join-Path $release 'tools\go_live.py') @('--status') | Out-Null }
if (-not $withWindows.Count) { Write-Output 'The tasks run while you are signed in. To let them start with Windows, run start-with-windows.ps1 once as administrator.' }
