# Traz para este computador a cópia diária dos dados do Observatório (o servidor gera às 03:30 UTC,
# servidor/copia-dados.sh). Confere o sha256 com o do servidor, testa se o arquivo abre e guarda 30.
# Acesso: chave SSH do usuário. Rodar à mão:
#   powershell -NoProfile -ExecutionPolicy Bypass -File servidor\copiar-dados-para-o-pc.ps1

$ErrorActionPreference = 'Stop'
$PastaServidor = '/var/backups/observatorio/dados'
$Destino = Join-Path $env:USERPROFILE 'Backups-Observatorio'
$Manter = 30
$Registro = Join-Path $Destino 'registro.txt'
# O endereço do servidor fica fora do código: uma linha, como usuario@servidor.exemplo
$ArquivoServidor = Join-Path $Destino 'servidor.txt'

New-Item -ItemType Directory -Force -Path $Destino | Out-Null
function Anotar($texto) {
  $linha = "$(Get-Date -Format 'yyyy-MM-dd HH:mm') $texto"
  Add-Content -Path $Registro -Value $linha -Encoding utf8
  Write-Output $linha
}

try {
  if (-not (Test-Path $ArquivoServidor)) { throw "falta o arquivo $ArquivoServidor com o endereço do servidor" }
  $Servidor = (Get-Content $ArquivoServidor -TotalCount 1).Trim()
  if ($Servidor -notmatch '^[\w.-]+@[\w.-]+$') { throw 'endereço do servidor inválido em servidor.txt' }
  $info = & ssh -o BatchMode=yes -o ConnectTimeout=20 $Servidor "cd $PastaServidor && f=`$(ls dados-*.tgz | sort | tail -1) && sha256sum `$f"
  if ($LASTEXITCODE -ne 0 -or -not $info) { throw 'não consegui ler a lista de cópias no servidor' }
  $hashServidor, $nome = ("$info" -split '\s+', 2)
  $nome = $nome.Trim()
  if ($nome -notmatch '^dados-\d{4}-\d{2}-\d{2}\.tgz$' -or $hashServidor -notmatch '^[0-9a-f]{64}$') { throw 'resposta inesperada do servidor' }
  $local = Join-Path $Destino $nome

  if ((Test-Path $local) -and (Get-FileHash -Algorithm SHA256 $local).Hash.ToLower() -eq $hashServidor) {
    Anotar "ok (já tinha) $nome"
  } else {
    $temp = "$local.parcial"
    & scp -q -o BatchMode=yes -o ConnectTimeout=20 "${Servidor}:$PastaServidor/$nome" $temp
    if ($LASTEXITCODE -ne 0) { throw "falhou a cópia de $nome" }
    if ((Get-FileHash -Algorithm SHA256 $temp).Hash.ToLower() -ne $hashServidor) { Remove-Item $temp -Force; throw "cópia de $nome chegou diferente do servidor" }
    $conteudo = & "$env:SystemRoot\System32\tar.exe" -tzf $temp
    if ($LASTEXITCODE -ne 0 -or -not ($conteudo -match 'acesso-livre/cotas\.json')) { Remove-Item $temp -Force; throw "cópia de $nome não abre ou veio sem os créditos" }
    Move-Item $temp $local -Force
    Get-ChildItem $Destino -Filter 'dados-*.tgz' | Sort-Object Name -Descending | Select-Object -Skip $Manter | Remove-Item -Force
    Anotar "ok $nome ($((Get-Item $local).Length) bytes, conferido)"
  }

  # Cópia velha = o servidor parou de gerar. Fica avisado no registro.
  $data = [datetime]::ParseExact($nome.Substring(6, 10), 'yyyy-MM-dd', $null)
  if (((Get-Date) - $data).TotalDays -gt 2.5) { Anotar "ATENÇÃO: a cópia mais nova do servidor é de $($data.ToString('dd/MM')); o servidor parou de gerar?" }
} catch {
  Anotar "FALHOU: $($_.Exception.Message)"
  exit 1
}
