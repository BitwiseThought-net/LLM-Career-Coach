<#
.SYNOPSIS
Encrypt or decrypt a profile file. PowerShell version of profile-crypt.sh.

Settings come from the environment or tools\.env; without PROFILE_ENCRYPT_KEY you
are asked for the key.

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
    [Alias('f')][switch]$Force
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

$python = $null
$candidates = @((Join-Path $root '.venv\Scripts\python.exe'), 'python3', 'python', 'py')
foreach ($candidate in $candidates) {
    if (-not (Get-Command $candidate -ErrorAction SilentlyContinue)) { continue }
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { & $candidate -c 'import cryptography' 2>$null } finally { $ErrorActionPreference = $previous }
    if ($LASTEXITCODE -eq 0) { $python = $candidate; break }
}
if (-not $python) {
    [Console]::Error.WriteLine("Error: Python with 'cryptography' is needed: pip install -r $root\requirements.txt")
    exit 1
}

$arguments = @((Join-Path $root 'profile_crypt.py'), $Action, $InputFile)
if ($OutputFile) { $arguments += $OutputFile }
if ($Algorithm) { $arguments += @('--algorithm', $Algorithm) }
if ($Force) { $arguments += '--force' }
& $python @arguments
exit $LASTEXITCODE
