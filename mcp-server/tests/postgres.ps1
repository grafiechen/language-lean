param([Parameter(Mandatory)][string]$PgBin)
$ErrorActionPreference = "Stop"
$PgBin = (Resolve-Path -LiteralPath $PgBin).Path
$root = [IO.Path]::GetTempPath()
$id = [guid]::NewGuid().ToString("N")
$dir = Join-Path $root "ll-ai-test-$id"
$bin = Join-Path $PgBin 'pg_ctl.exe'
$started = $false
$created = $false
$vars = @{}
foreach ($n in 'LL_TEST_PG_PORT','LL_TEST_PG_USER','LL_TEST_PG_PASSWORD') {
    $vars[$n]=[Environment]::GetEnvironmentVariable($n)
}
Push-Location (Join-Path $PSScriptRoot '../../backend')
try {
    $env:LL_TEST_PG_USER = "ll_test_$id"
    $env:LL_TEST_PG_PASSWORD = [guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")
    $socket = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0)
    $socket.Start()
    $env:LL_TEST_PG_PORT = $socket.LocalEndpoint.Port
    $socket.Stop()
    if (Test-Path -LiteralPath $dir) { throw "Test directory already exists" }
    New-Item -ItemType Directory -Path $dir | Out-Null
    $created = $true
    $passwordFile = [IO.Path]::GetTempFileName()
    try {
        [IO.File]::WriteAllText($passwordFile,$env:LL_TEST_PG_PASSWORD)
        & (Join-Path $PgBin 'initdb.exe') -D $dir -E UTF8 --locale=C -U $env:LL_TEST_PG_USER -A scram-sha-256 "--pwfile=$passwordFile" --no-sync
    } finally { Remove-Item -LiteralPath $passwordFile }
    if ($LASTEXITCODE) { throw "initdb failed" }
    $argsCtl = @('-D', ('"{0}"' -f $dir), '-l', ('"{0}"' -f (Join-Path $dir 'postgres.log')), '-o', ('"-h 127.0.0.1 -p {0}"' -f $env:LL_TEST_PG_PORT), '-w', 'start')
    $ctl = Start-Process -FilePath $bin -ArgumentList $argsCtl -WindowStyle Hidden -PassThru
    $ctl.WaitForExit()
    if ($ctl.ExitCode) { throw "pg_ctl failed" }
    $started = $true
    & mvn -o -q '-Dtest=AiOAuthIntegrationTest' '-Dai.pg.test=true' '-Dai.mcp.e2e=true' test
    if ($LASTEXITCODE) { throw "PostgreSQL MCP regression failed" }
} finally {
    Pop-Location
    foreach ($n in $vars.Keys) { [Environment]::SetEnvironmentVariable($n,$vars[$n]) }
    if ($started) {
        & $bin -D $dir -w -m fast stop
        if ($LASTEXITCODE) { throw "Unable to stop the isolated test server" }
    }
    if ($created -and (Test-Path -LiteralPath $dir) -and
        ((Resolve-Path -LiteralPath $dir).Path -eq [IO.Path]::Combine($root,"ll-ai-test-$id")) -and
        !(Test-Path -LiteralPath (Join-Path $dir 'postmaster.pid'))) {
        Remove-Item -LiteralPath $dir -Recurse -Force
    }
}
