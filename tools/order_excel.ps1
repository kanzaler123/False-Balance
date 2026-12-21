# Run from the repository root on Windows with desktop Excel installed.
$ErrorActionPreference = 'Stop'
$awards = Import-Csv -LiteralPath 'examples/awards.csv'
$directory = Import-Csv -LiteralPath 'examples/directory.csv'
$approvals = Import-Csv -LiteralPath 'examples/approvals.csv'
$correct = Import-Csv -LiteralPath 'examples/correct.csv'
if ($awards.Count -ne 6 -or $directory.Count -ne 6 -or $approvals.Count -ne 4 -or $correct.Count -ne 6) {
    throw 'This experiment requires the six-award example.'
}

function Get-DirectoryOrder([int[]]$Order) {
    if ($Order.Count -eq 6) { return ,$Order }
    foreach ($index in 0..5) {
        if ($index -notin $Order) { Get-DirectoryOrder ($Order + $index) }
    }
}

# A:D are the awards and expected aliases. E:F hold each directory order. G:H hold approvals.
$values = [object[,]]::new(4320, 8)
$formulas = [object[,]]::new(4320, 2)
$total = [decimal]0
foreach ($i in 0..5) {
    foreach ($field in 'award_id', 'winner_id', 'amount_usd') {
        if ($awards[$i].$field -cne $correct[$i].$field) { throw "Mismatch in $field" }
    }
    $total += [decimal]::Parse($awards[$i].amount_usd, [cultureinfo]::InvariantCulture)
}
foreach ($i in 0..3) {
    $values[$i, 6] = $approvals[$i].winner_id
    $values[$i, 7] = $approvals[$i].approved_alias
}
$row = 0
foreach ($order in (Get-DirectoryOrder @())) {
    $start = $row + 1
    $end = $row + 6
    foreach ($i in 0..5) {
        $entry = $directory[$order[$i]]
        $values[$row, 0] = $awards[$i].award_id
        $values[$row, 1] = $awards[$i].winner_id
        $values[$row, 2] = $awards[$i].amount_usd
        $values[$row, 3] = $correct[$i].payout_alias
        $values[$row, 4] = $entry.winner_id
        $values[$row, 5] = $entry.payout_alias
        $key = 'B' + ($row + 1)
        $first = "VLOOKUP($key,E${start}:F$end,2,FALSE)"
        $approved = "VLOOKUP($key,G1:H4,2,FALSE)"
        $formulas[$row, 0] = "=IFNA($first,$approved)"
        $formulas[$row, 1] = "=IFNA($approved,$first)"
        $row++
    }
}
if ($row -ne 4320 -or $total -ne 500) { throw 'Unexpected order count or award total.' }
if (Get-Process -Name EXCEL -ErrorAction SilentlyContinue) { throw 'Excel is already running. Skipping.' }

$books = $book = $sheets = $sheet = $data = $output = $null
$excel = New-Object -ComObject Excel.Application
try {
    $version = $excel.Version
    $books = $excel.Workbooks
    if ($books.Count) { throw 'Expected an empty Excel instance.' }
    $book = $books.Add(-4167)
    $sheets = $book.Worksheets
    $sheet = $sheets.Item(1)
    $data = $sheet.Range('A1:H4320')
    $data.NumberFormat = '@'
    $data.Value2 = $values
    $output = $sheet.Range('I1:J4320')
    $output.Formula = $formulas
    $sheet.Calculate()
    $results = $output.Value2
} finally {
    if ($null -ne $book) { $book.Close($false) }
    if ($null -ne $books -and $books.Count -eq 0) { $excel.Quit() }
    foreach ($obj in $output, $data, $sheet, $sheets, $book, $books, $excel) {
        if ($null -ne $obj) { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($obj) }
    }
}

Write-Output "Microsoft Excel $version | 720 directory orders | 6 awards | USD $total"
foreach ($column in 1, 2) {
    $counts = @(0, 0, 0)
    for ($offset = 0; $offset -lt $row; $offset += 6) {
        $wrong = 0
        foreach ($n in 1..6) {
            $r = $offset + $n
            if ($results[$r, $column] -isnot [string]) { throw "Excel lookup error on row $r" }
            if ($results[$r, $column] -cne $values[($r - 1), 3]) { $wrong++ }
        }
        $counts[$wrong]++
    }
    $strategy = @('Directory first', 'Approval first')[$column - 1]
    Write-Output "$strategy | orders with 0, 1, 2 wrong destinations | $counts"
    if (($counts -join ' ') -ne @('180 360 180', '720 0 0')[$column - 1]) { throw 'Unexpected result.' }
}
