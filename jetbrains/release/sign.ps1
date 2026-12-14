#requires -Version 7.2
param([switch]$CreateKey)
$ErrorActionPreference = 'Stop'
if (!$IsWindows) { throw 'Signing uses Windows DPAPI.' }
$root = Split-Path -Parent $PSScriptRoot
$tool = Join-Path $root '.local/zip-signer-0.1.45.jar'
if (!(Test-Path -LiteralPath $tool)) {
    [void][IO.Directory]::CreateDirectory((Split-Path -Parent $tool))
    Invoke-WebRequest 'https://repo.maven.apache.org/maven2/org/jetbrains/marketplace-zip-signer/0.1.45/marketplace-zip-signer-0.1.45-cli.jar' -OutFile $tool
}
if ((Get-FileHash -LiteralPath $tool).Hash -ne 'fc48b8a4165907e8164fc2a1256ed0d0fe6f7b25acb33ac48660ab13e7f64bb8') { throw 'Signer hash mismatch' }
$version = ([xml](Get-Content -LiteralPath "$root/src/main/resources/META-INF/plugin.xml" -Raw)).'idea-plugin'.version
$source = "$root/build/distributions/linesprout-jetbrains-$version.zip"
$report = Get-Content -Raw -LiteralPath ($source -replace '\.zip$', '.report.json') | ConvertFrom-Json
if (!$report.testsRun -or $report.sha256 -ne (Get-FileHash -LiteralPath $source).Hash) { throw 'Tested build required' }
$keys = Join-Path $env:LOCALAPPDATA 'LineSprout\signing'
$store = Join-Path $keys 'linesprout.p12'
$secret = Join-Path $keys 'pass.dpapi'
$dest = Join-Path $root "build/marketplace/$version"
[void][IO.Directory]::CreateDirectory($dest)
$cert = Join-Path $dest 'author.crt'
$zip = Join-Path $dest "linesprout-jetbrains-$version-signed.zip"
$tempZip = Join-Path $dest ([guid]::NewGuid().ToString()+'.tmp')
if ($CreateKey) {
    if ((Test-Path -LiteralPath $store) -or (Test-Path -LiteralPath $secret)) { throw 'Refusing to replace signing keys. Run without -CreateKey.' }
    [void][IO.Directory]::CreateDirectory($keys)
    $acl = [Security.AccessControl.DirectorySecurity]::new()
    $acl.SetAccessRuleProtection($true, $false)
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.WindowsIdentity]::GetCurrent().User,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
    Set-Acl -LiteralPath $keys -AclObject $acl
    $random = [Security.Cryptography.RandomNumberGenerator]::GetBytes(48)
    $protected = [Security.Cryptography.ProtectedData]::Protect($random,$null,'CurrentUser')
    [IO.File]::WriteAllBytes($secret, $protected)
}
$pass = [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($secret),$null,'CurrentUser'))
try {
    $env:LINESPROUT_LOCAL_KEY_PASSWORD = $pass
    if ($CreateKey) {
        keytool -genkeypair -alias linesprout -keystore $store -storetype PKCS12 -storepass:env LINESPROUT_LOCAL_KEY_PASSWORD -dname 'CN=huaqinlu, OU=LineSprout' -keyalg RSA -keysize 4096 -validity 1095 -noprompt
        if ($LASTEXITCODE) { throw 'Key generation failed' }
    }
    keytool -exportcert -alias linesprout -keystore $store -storepass:env LINESPROUT_LOCAL_KEY_PASSWORD -rfc -file $cert
    if ($LASTEXITCODE) { throw 'Certificate export failed' }
} finally { Remove-Item Env:LINESPROUT_LOCAL_KEY_PASSWORD -ErrorAction SilentlyContinue }
try {
    $pass | java -cp $tool "$PSScriptRoot/Sign.java" $source $tempZip $store
    if ($LASTEXITCODE) { throw 'Signing failed' }
    java -jar $tool verify -in $tempZip -cert $cert
    if ($LASTEXITCODE) { throw 'Invalid signature' }
    [IO.File]::Move($tempZip,$zip,$true)
    $hash = (Get-FileHash -LiteralPath $zip).Hash.ToLowerInvariant()
    "$hash  $([IO.Path]::GetFileName($zip))" | Set-Content -Encoding ascii -LiteralPath "$zip.sha256"
    Write-Output "$zip $hash"
} finally {
    $pass = $null
    if (Test-Path -LiteralPath $tempZip) { Remove-Item -LiteralPath $tempZip }
}
