const characters = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-?. ";
const bitmaps = [
  "75557", "26227", "71747", "71717", "55711", "74717", "74757", "71111", "75757", "75711",
  "25755", "65656", "34443", "65556", "74647", "74644", "34553", "55755", "72227", "11152",
  "55655", "44447", "57755", "57775", "25552", "65644", "25573", "65655", "34616", "72222",
  "55557", "55552", "55577", "55255", "55222", "71247", "00700", "61202", "00002", "00000",
];
export const matrixFont = Object.fromEntries(Array.from(characters, (character, index) => [character, Number.parseInt(bitmaps[index], 8)]));
export const matrixText = (text: string) => text.normalize("NFD").replace(/\p{Mark}/gu, "").toUpperCase().replaceAll("Đ", "D");
