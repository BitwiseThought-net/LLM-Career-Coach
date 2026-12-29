<#
.SYNOPSIS
Encrypt or decrypt a profile file. PowerShell version of profile-crypt.sh.

Settings come from the environment or tools\.env; without PROFILE_ENCRYPT_KEY you
are asked for the key. The first run installs whatever is missing.
Run with --help or -Help for usage and options.

.EXAMPLE
.\tools\profile-crypt.ps1 encrypt profile.json
.EXAMPLE
.\tools\profile-crypt.ps1 decrypt profile.crypt profile.json -Force
#>
[CmdletBinding()]
param(
    [Parameter(Position = 0)][string]$Action,
    [Parameter(Position = 1)][string]$InputFile,
    [Parameter(Position = 2)][string]$OutputFile,
    [Alias('a')][string]$Algorithm,
    [Alias('f')][switch]$Force,
    [Alias('h')][switch]$Help,
    # Catches the spellings profile-crypt.sh uses: --force and --algorithm NAME.
    [Parameter(ValueFromRemainingArguments = $true)][string[]]$Rest
)

$ErrorActionPreference = 'Stop'

$usage = @'
Encrypt or decrypt a profile file.

USAGE
  .\tools\profile-crypt.ps1 encrypt INPUT [OUTPUT] [-Algorithm NAME] [-Force]
  .\tools\profile-crypt.ps1 decrypt INPUT [OUTPUT] [-Force]
  .\tools\profile-crypt.ps1 -Help

PARAMETERS
  encrypt   Encrypt a plain JSON profile.
  decrypt   Turn an encrypted profile back into plain JSON.
  INPUT     The file to read. It is not changed unless it is also OUTPUT.
  OUTPUT    The file to write. Default: INPUT with its extension replaced by
            .crypt (encrypt) or .json (decrypt).

OPTIONS
  -Algorithm NAME, -a, --algorithm
            Encryption algorithm (encrypt only; decrypt reads it from the file).
  -Force, -f, --force
            Overwrite OUTPUT if it already exists.
  -Help, -h, --help
            Show this help and exit.

ALGORITHMS
  AES-256-GCM (default), AES-128-GCM, AES-256-CBC-HMAC-SHA256

SETTINGS
  Read from the environment, then from tools/.env (lines of NAME=value).
  PROFILE_ENCRYPT_KEY        The passphrase; you are asked for it if unset.
                             To encrypt it needs at least 16 characters.
  PROFILE_ENCRYPT_ALGORITHM  The algorithm used when -Algorithm is not given.
  The key is never taken from the command line. A lost key cannot be recovered.

EXAMPLES
  .\tools\profile-crypt.ps1 encrypt profile.json
  .\tools\profile-crypt.ps1 encrypt profile.json profile.data -Algorithm AES-128-GCM -Force
  .\tools\profile-crypt.ps1 decrypt profile.data profile.json

The first run that encrypts or decrypts installs whatever is missing.
'@

# Help comes first, so that asking for it never installs anything. PowerShell
# reads "--help" as a plain value, so it can arrive in any position.
if ($Help -or (@($Action, $InputFile, $OutputFile) + @($Rest) | Where-Object { $_ -in '--help', '-help', '-h' })) {
    Write-Output $usage
    exit 0
}
if ($Action -notin 'encrypt', 'decrypt' -or -not $InputFile) {
    [Console]::Error.WriteLine($usage)
    exit 2
}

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
