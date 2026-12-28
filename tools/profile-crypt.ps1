<#
.SYNOPSIS
Encrypt or decrypt a profile file. PowerShell version of profile-crypt.sh.

Settings come from the environment or tools\.env; without PROFILE_ENCRYPT_KEY you
are asked for the key. The first run installs whatever is missing.

.EXAMPLE
.\tools\profile-crypt.ps1 encrypt profile.json
.EXAMPLE
.\tools\profile-crypt.ps1 decrypt profile.crypt profile.json -Force
#>
[CmdletBinding()]
param(
    [Parameter(Position = 0, Mandatory = $true)][ValidateSet('encrypt', 'decrypt')][string]$Action,
    [Parameter(Position = 1, Mandatory = $true)][string]$InputFile,
    [Parameter(Position = 2)][string]$OutputFile,
    [Alias('a')][string]$Algorithm,
    [Alias('f')][switch]$Force,
    # Catches the spellings profile-crypt.sh uses: --force and --algorithm NAME.
    [Parameter(ValueFromRemainingArguments = $true)][string[]]$Rest
)

$ErrorActionPreference = 'Stop'

# PowerShell reads "--force" as a plain value, possibly as the output file name.
$extra = @(@($OutputFile) + @($Rest) | Where-Object { $_ })
$OutputFile = $null
for ($i = 0; $i -lt $extra.Count; $i++) {
    if ($extra[$i] -eq '--force') { $Force = $true }
    elseif ($extra[$i] -eq '--algorithm' -and $i + 1 -lt $extra.Count) { $Algorithm = $extra[++$i] }
    elseif ($extra[$i] -notlike '-*' -and -not $OutputFile) { $OutputFile = $extra[$i] }
    else {
        [Console]::Error.WriteLine("Error: unexpected argument '$($extra[$i])'")
        exit 2
    }
}
$root = Split-Path -Parent $PSScriptRoot
$venv = Join-Path $root '.venv-profile-crypt'
$onWindows = $env:OS -eq 'Windows_NT'
$venvPython = if ($onWindows) { Join-Path $venv 'Scripts\python.exe' } else { Join-Path $venv 'bin/python' }

function Stop-Script([string]$Message) {
    [Console]::Error.WriteLine("Error: $Message")
    exit 1
}

# Runs a program, showing its output, and returns whether it succeeded. Windows
# PowerShell 5.1 treats anything on stderr as an error, so only the exit code counts.
function Invoke-Tool {
    param([string]$Program, [string[]]$Arguments, [switch]$Quiet)
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        if ($Quiet) { & $Program @Arguments *> $null } else { & $Program @Arguments | Out-Host }
        return $LASTEXITCODE -eq 0
    } catch {
        return $false
    } finally {
        $ErrorActionPreference = $previous
    }
}

# Python 3.10+ only. This also skips the Microsoft Store placeholder "python".
$versionCheck = 'import sys; sys.exit(sys.version_info < (3, 10))'
$readyCheck = 'import sys, cryptography; sys.exit(sys.version_info < (3, 10))'

function Find-Python {
    $candidates = @('py', 'python3', 'python')
    if ($onWindows) {
        # A fresh install is not on this window's PATH yet, so look where it goes.
        $candidates += @(Get-ChildItem -Path "$env:LOCALAPPDATA\Programs\Python\Python3*\python.exe",
            "$env:ProgramFiles\Python3*\python.exe" -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
    }
    foreach ($candidate in $candidates) {
        if (Invoke-Tool $candidate @('-c', $versionCheck) -Quiet) { return $candidate }
    }
    return $null
}

$python = @($venvPython, 'python3', 'python') |
    Where-Object { Invoke-Tool $_ @('-c', $readyCheck) -Quiet } | Select-Object -First 1

if (-not $python) {
    $base = Find-Python
    if (-not $base) {
        if (-not $onWindows) {
            # The shell script knows the package managers on macOS and Linux.
            $forward = @((Join-Path $PSScriptRoot 'profile-crypt.sh'), $Action, $InputFile)
            if ($OutputFile) { $forward += $OutputFile }
            if ($Algorithm) { $forward += @('--algorithm', $Algorithm) }
            if ($Force) { $forward += '--force' }
            & bash @forward
            exit $LASTEXITCODE
        }
        if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
            Stop-Script 'Python is missing and winget is not available to install it automatically.'
        }
        Write-Host 'Installing Python...'
        $null = Invoke-Tool 'winget' @('install', '--id', 'Python.Python.3.12', '--exact', '--scope', 'user',
            '--silent', '--accept-package-agreements', '--accept-source-agreements')
        $base = Find-Python
        if (-not $base) { Stop-Script 'Python could not be installed automatically. Open a new window and try again.' }
    }
    Write-Host "First run: installing dependencies into $venv ..."
    if (-not (Invoke-Tool $base @('-m', 'venv', '--clear', $venv))) { Stop-Script 'could not create the Python environment.' }
    $install = @('-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '--require-hashes',
        '--only-binary=:all:', '-r', (Join-Path $root 'requirements.lock'))
    if (-not (Invoke-Tool $venvPython $install)) { Stop-Script 'could not install the dependencies. Check your network and try again.' }
    $python = $venvPython
}

$arguments = @((Join-Path $root 'profile_crypt.py'), $Action, $InputFile)
if ($OutputFile) { $arguments += $OutputFile }
if ($Algorithm) { $arguments += @('--algorithm', $Algorithm) }
if ($Force) { $arguments += '--force' }
& $python @arguments
exit $LASTEXITCODE
