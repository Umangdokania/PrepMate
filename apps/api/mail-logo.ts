// 32px version of apps/web/icon.svg for email clients that block remote images.
const rows = [
  "......bbbbbbbbbbbbbbbbbbbb......",
  "....bbbbbbbbbbbbbbbbbbbbbbbb....",
  "...bbbbbbbbbbbbbbbbbbbbbbbbbb...",
  "..bbbbbbbbbbbbbbbbbbbbbbbbbbbb..",
  ".bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.",
  ".bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.",
  "bbbbbbbbbbwwwwwwwwwwwbbbbbbbbbbb",
  "bbbbbbbbbwwwwwwwwwwwwwwbbbbbbbbb",
  "bbbbbbbbwwwwwwwwwwwwwwwwbbbbbbbb",
  "bbbbbbbbwwwwwwwwwwwwwwwwbbbbbbbb",
  "bbbbbbbbwwwwwbbbbbbwwwwwwbbbbbbb",
  "bbbbbbbbwwwwwbbbbbbbwwwwwbbbbbbb",
  "bbbbbbbbwwwwbbbbbbbbbwwwwbbbbbbb",
  "bbbbbbbbwwwwbbbbbbbbbwwwwbbbbbbb",
  "bbbbbbbbwwwwbbbbbbbbbwwwwbbbbbbb",
  "bbbbbbbbwwwwbbbbbbbbwwwwwbbbbbbb",
  "bbbbbbbbwwwwbbbbbbbwwwwwwbbbbbbb",
  "bbbbbbbbwwwwwwwwwwwwwwwwbbbbbbbb",
  "bbbbbbbbwwwwwwwwwwwwwwwwbbbbbbbb",
  "bbbbbbbbwwwwwwwwwwwwwwwbbbbbbbbb",
  "bbbbbbbbwwwwwwwwwwwwwbbbbbbbbbbb",
  "bbbbbbbbwwwwwbbbbbbbbbbbbbbbbbbb",
  "bbbbbbbbwwwwbbbbbbbbbmmmbbbbbbbb",
  "bbbbbbbbwwwbbbbbbbbbmmmmmbbbbbbb",
  "bbbbbbbbwwbbbbbbbbbbmmmmmbbbbbbb",
  "bbbbbbbbwbbbbbbbbbbbmmmmmbbbbbbb",
  ".bbbbbbbbbbbbbbbbbbbbmmmbbbbbbb.",
  ".bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.",
  "..bbbbbbbbbbbbbbbbbbbbbbbbbbbb..",
  "...bbbbbbbbbbbbbbbbbbbbbbbbbb...",
  "....bbbbbbbbbbbbbbbbbbbbbbbb....",
  "......bbbbbbbbbbbbbbbbbbbb......"
];
const pixels = rows.map((row,y) => {
  const blue = "#" + [105,119,246].map((v,i) =>
    Math.round(v + ([52,51,163][i]-v)*y/31).toString(16)).join("");
  // The first row sets the column widths for the fixed-layout table.
  const runs = y === 0 ? row.split("") : row.match(/(.)\1*/g) || [];
  const cells = runs.map(run => {
    const color = run[0]==="w" ? "#ffffff" : run[0]==="m" ? "#8ff6cd" : blue;
    const size = y === 0 ? 'width="1"' : 'colspan="'+run.length+'"';
    return '<td '+size+(run[0]==="." ? "" : ' bgcolor="'+color+'"')+'></td>';
  });
  return '<tr height="1">'+cells.join("")+'</tr>';
}).join("");

export const mailLogo = '<table role="presentation" aria-hidden="true" title="PrepMate" width="32" height="32" cellpadding="0" cellspacing="0" style="table-layout:fixed;border-collapse:collapse;font-size:0;line-height:0">'+pixels+'</table>';
