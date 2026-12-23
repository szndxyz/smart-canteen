# Opens the Windows Defender Firewall inbound rule for the Smart Canteen port
# so phones on the same Wi-Fi can reach this PC. Run once (auto-run by the .bat).
$port = if ($args.Count -ge 1) { [int]$args[0] } else { 8080 }
$ruleName = "Smart Canteen (TCP $port)"

$existing = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
if ($existing) {
    Write-Host "[firewall] rule already exists: $ruleName"
    exit 0
}

try {
    New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Action Allow `
        -Protocol TCP -LocalPort $port -Profile Private,Domain -ErrorAction Stop | Out-Null
    Write-Host "[firewall] inbound rule created for TCP $port"
} catch {
    Write-Host "[firewall] could not add rule (needs admin). If the phone can't connect,"
    Write-Host "           run once in an Administrator PowerShell:"
    Write-Host "           New-NetFirewallRule -DisplayName '$ruleName' -Direction Inbound -Action Allow -Protocol TCP -LocalPort $port -Profile Private,Domain"
}
