/**
 * A small opening book. It names the opening a game is in and tells which
 * book moves can come next. It also drives the "Book" move rating.
 *
 * Every line is a list of SAN moves from the starting position.
 */

type BookLine = [eco: string, name: string, moves: string];

const BOOK_LINES: BookLine[] = [
  // 1. e4
  ['B00', "King's Pawn Opening", 'e4'],
  ['C20', 'Open Game', 'e4 e5'],
  ['C40', "King's Knight Opening", 'e4 e5 Nf3'],
  ['C41', 'Philidor Defense', 'e4 e5 Nf3 d6'],
  ['C42', "Petrov's Defense", 'e4 e5 Nf3 Nf6'],
  ['C42', "Petrov's Defense: Classical", 'e4 e5 Nf3 Nf6 Nxe5 d6'],
  ['C40', 'Latvian Gambit', 'e4 e5 Nf3 f5'],
  ['C44', "King's Knight Opening: Normal Variation", 'e4 e5 Nf3 Nc6'],
  ['C44', 'Scotch Game', 'e4 e5 Nf3 Nc6 d4'],
  ['C45', 'Scotch Game: Classical', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4'],
  ['C45', 'Scotch Game: Schmidt Variation', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6'],
  ['C46', 'Four Knights Game', 'e4 e5 Nf3 Nc6 Nc3'],
  ['C47', 'Four Knights Game: Scotch Variation', 'e4 e5 Nf3 Nc6 Nc3 Nf6'],
  ['C48', 'Four Knights Game: Spanish Variation', 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5'],
  ['C50', 'Italian Game', 'e4 e5 Nf3 Nc6 Bc4'],
  ['C50', 'Giuoco Piano', 'e4 e5 Nf3 Nc6 Bc4 Bc5'],
  ['C53', 'Giuoco Piano: Main Line', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3'],
  ['C54', 'Giuoco Piano: Main Line', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4'],
  ['C51', 'Evans Gambit', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4'],
  ['C50', 'Italian Game: Giuoco Pianissimo', 'e4 e5 Nf3 Nc6 Bc4 Bc5 d3'],
  ['C50', 'Italian Game: Hungarian Defense', 'e4 e5 Nf3 Nc6 Bc4 Be7'],
  ['C55', 'Two Knights Defense', 'e4 e5 Nf3 Nc6 Bc4 Nf6'],
  ['C57', 'Two Knights Defense: Knight Attack', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5'],
  ['C57', 'Two Knights Defense: Fried Liver Attack', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7'],
  ['C60', 'Ruy Lopez', 'e4 e5 Nf3 Nc6 Bb5'],
  ['C65', 'Ruy Lopez: Morphy Defense', 'e4 e5 Nf3 Nc6 Bb5 a6'],
  ['C78', 'Ruy Lopez: Morphy Defense, Main Line', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'],
  ['C68', 'Ruy Lopez: Exchange Variation', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6'],
  ['C65', 'Ruy Lopez: Berlin Defense', 'e4 e5 Nf3 Nc6 Bb5 Nf6'],
  ['C67', 'Ruy Lopez: Berlin Defense, Open', 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4'],
  ['C64', 'Ruy Lopez: Classical Defense', 'e4 e5 Nf3 Nc6 Bb5 Bc5'],
  ['C62', 'Ruy Lopez: Steinitz Defense', 'e4 e5 Nf3 Nc6 Bb5 d6'],
  ['C60', 'Ruy Lopez: Cozio Defense', 'e4 e5 Nf3 Nc6 Bb5 Nge7'],
  ['C60', 'Ruy Lopez: Bird Variation', 'e4 e5 Nf3 Nc6 Bb5 Nd4'],
  ['C25', 'Vienna Game', 'e4 e5 Nc3'],
  ['C26', 'Vienna Game: Falkbeer Variation', 'e4 e5 Nc3 Nf6'],
  ['C29', 'Vienna Gambit', 'e4 e5 Nc3 Nf6 f4'],
  ['C30', "King's Gambit", 'e4 e5 f4'],
  ['C33', "King's Gambit Accepted", 'e4 e5 f4 exf4'],
  ['C33', "King's Gambit Accepted: King's Knight", 'e4 e5 f4 exf4 Nf3'],
  ['C33', "King's Gambit Accepted: Bishop's Gambit", 'e4 e5 f4 exf4 Bc4'],
  ['C30', "King's Gambit Declined", 'e4 e5 f4 Bc5'],
  ['C23', "Bishop's Opening", 'e4 e5 Bc4'],
  ['C21', 'Center Game', 'e4 e5 d4'],
  ['C20', "King's Pawn Game: Wayward Queen Attack", 'e4 e5 Qh5'],
  ['B20', 'Sicilian Defense', 'e4 c5'],
  ['B27', 'Sicilian Defense: Modern Variations', 'e4 c5 Nf3'],
  ['B50', 'Sicilian Defense: Modern Variations, Main Line', 'e4 c5 Nf3 d6'],
  ['B90', 'Sicilian Defense: Najdorf Variation', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'],
  ['B70', 'Sicilian Defense: Dragon Variation', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6'],
  ['B60', 'Sicilian Defense: Richter-Rauzer Variation', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6 Bg5'],
  ['B56', 'Sicilian Defense: Classical Variation', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6'],
  ['B40', 'Sicilian Defense: French Variation', 'e4 c5 Nf3 e6'],
  ['B44', 'Sicilian Defense: Taimanov Variation', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6'],
  ['B30', 'Sicilian Defense: Old Sicilian', 'e4 c5 Nf3 Nc6'],
  ['B32', 'Sicilian Defense: Open', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4'],
  ['B33', 'Sicilian Defense: Sveshnikov Variation', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5'],
  ['B23', 'Sicilian Defense: Closed', 'e4 c5 Nc3'],
  ['B23', 'Sicilian Defense: Grand Prix Attack', 'e4 c5 Nc3 Nc6 f4'],
  ['B22', 'Sicilian Defense: Alapin Variation', 'e4 c5 c3'],
  ['B21', 'Sicilian Defense: Smith-Morra Gambit', 'e4 c5 d4 cxd4 c3'],
  ['B20', 'Sicilian Defense: Bowdler Attack', 'e4 c5 Bc4'],
  ['B51', 'Sicilian Defense: Moscow Variation', 'e4 c5 Nf3 d6 Bb5+'],
  ['B52', 'Sicilian Defense: Moscow Variation, Canal-Sokolsky', 'e4 c5 Nf3 d6 Bb5+ Bd7'],
  ['C00', 'French Defense', 'e4 e6'],
  ['C01', 'French Defense: Exchange Variation', 'e4 e6 d4 d5 exd5'],
  ['C02', 'French Defense: Advance Variation', 'e4 e6 d4 d5 e5'],
  ['C03', 'French Defense: Tarrasch Variation', 'e4 e6 d4 d5 Nd2'],
  ['C11', 'French Defense: Classical Variation', 'e4 e6 d4 d5 Nc3 Nf6'],
  ['C15', 'French Defense: Winawer Variation', 'e4 e6 d4 d5 Nc3 Bb4'],
  ['C10', 'French Defense: Rubinstein Variation', 'e4 e6 d4 d5 Nc3 dxe4'],
  ['B10', 'Caro-Kann Defense', 'e4 c6'],
  ['B12', 'Caro-Kann Defense: Advance Variation', 'e4 c6 d4 d5 e5'],
  ['B13', 'Caro-Kann Defense: Exchange Variation', 'e4 c6 d4 d5 exd5 cxd5'],
  ['B12', 'Caro-Kann Defense: Main Line', 'e4 c6 d4 d5'],
  ['B15', 'Caro-Kann Defense: Main Line', 'e4 c6 d4 d5 Nc3'],
  ['B15', 'Caro-Kann Defense: Main Line', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4'],
  ['B16', 'Caro-Kann Defense: Bronstein-Larsen Variation', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Nxf6+ gxf6'],
  ['B18', 'Caro-Kann Defense: Classical Variation', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5'],
  ['B01', 'Scandinavian Defense', 'e4 d5'],
  ['B01', 'Scandinavian Defense: Main Line', 'e4 d5 exd5 Qxd5'],
  ['B01', 'Scandinavian Defense: Main Line', 'e4 d5 exd5 Qxd5 Nc3'],
  ['B01', 'Scandinavian Defense: Modern Variation', 'e4 d5 exd5 Nf6'],
  ['B02', "Alekhine's Defense", 'e4 Nf6'],
  ['B03', "Alekhine's Defense: Four Pawns Attack", 'e4 Nf6 e5 Nd5 d4 d6 c4'],
  ['B03', "Alekhine's Defense: Modern", 'e4 Nf6 e5 Nd5 d4 d6 Nf3'],
  ['B07', 'Pirc Defense', 'e4 d6'],
  ['B07', 'Pirc Defense: Classical Variation', 'e4 d6 d4 Nf6 Nc3 g6'],
  ['B09', 'Pirc Defense: Austrian Attack', 'e4 d6 d4 Nf6 Nc3 g6 f4'],
  ['B06', 'Modern Defense', 'e4 g6'],
  ['B00', 'Nimzowitsch Defense', 'e4 Nc6'],
  ['B00', 'Owen Defense', 'e4 b6'],
  ['B00', 'St. George Defense', 'e4 a6'],

  // 1. d4
  ['A40', "Queen's Pawn Opening", 'd4'],
  ['D00', 'Closed Game', 'd4 d5'],
  ['D02', 'London System', 'd4 d5 Bf4'],
  ['D02', 'London System', 'd4 d5 Bf4 Nf6'],
  ['D02', 'London System', 'd4 Nf6 Bf4'],
  ['D02', 'London System', 'd4 Nf6 Nf3'],
  ['D00', "Queen's Pawn Game", 'd4 d5 Nf3'],
  ['D06', "Queen's Gambit", 'd4 d5 c4'],
  ['D20', "Queen's Gambit Accepted", 'd4 d5 c4 dxc4'],
  ['D21', "Queen's Gambit Accepted: Classical", 'd4 d5 c4 dxc4 Nf3'],
  ['D25', "Queen's Gambit Accepted: Main Line", 'd4 d5 c4 dxc4 Nf3 Nf6 e3'],
  ['D30', "Queen's Gambit Declined", 'd4 d5 c4 e6'],
  ['D35', "Queen's Gambit Declined: Normal Defense", 'd4 d5 c4 e6 Nc3 Nf6'],
  ['D37', "Queen's Gambit Declined: Classical Variation", 'd4 d5 c4 e6 Nc3 Nf6 Nf3'],
  ['D51', "Queen's Gambit Declined: Orthodox Defense", 'd4 d5 c4 e6 Nc3 Nf6 Bg5'],
  ['D43', 'Semi-Slav Defense', 'd4 d5 c4 e6 Nc3 Nf6 Nf3 c6'],
  ['D10', 'Slav Defense', 'd4 d5 c4 c6'],
  ['D11', 'Slav Defense', 'd4 d5 c4 c6 Nf3'],
  ['D11', 'Slav Defense: Modern Line', 'd4 d5 c4 c6 Nf3 Nf6'],
  ['D15', 'Slav Defense: Accepted', 'd4 d5 c4 c6 Nc3 dxc4'],
  ['D17', 'Slav Defense: Czech Variation', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4'],
  ['D08', 'Albin Countergambit', 'd4 d5 c4 e5'],
  ['D00', 'Blackmar-Diemer Gambit', 'd4 d5 e4'],
  ['A40', 'Englund Gambit', 'd4 e5'],
  ['A45', 'Indian Game', 'd4 Nf6'],
  ['A45', "Queen's Pawn Game: Trompowsky Attack", 'd4 Nf6 Bg5'],
  ['A43', 'Old Benoni Defense', 'd4 c5'],
  ['A80', 'Dutch Defense', 'd4 f5'],
  ['A82', 'Dutch Defense: Staunton Gambit', 'd4 f5 e4'],
  ['A80', 'Dutch Defense: Classical Variation', 'd4 f5 c4 Nf6'],
  ['A50', 'Indian Defense', 'd4 Nf6 c4'],
  ['A50', 'Indian Game: East Indian Defense', 'd4 Nf6 c4 e6'],
  ['E20', 'Nimzo-Indian Defense', 'd4 Nf6 c4 e6 Nc3 Bb4'],
  ['E40', 'Nimzo-Indian Defense: Rubinstein Variation', 'd4 Nf6 c4 e6 Nc3 Bb4 e3'],
  ['E32', 'Nimzo-Indian Defense: Classical Variation', 'd4 Nf6 c4 e6 Nc3 Bb4 Qc2'],
  ['E12', "Queen's Indian Defense", 'd4 Nf6 c4 e6 Nf3 b6'],
  ['E15', "Queen's Indian Defense: Fianchetto Variation", 'd4 Nf6 c4 e6 Nf3 b6 g3'],
  ['E00', 'Catalan Opening', 'd4 Nf6 c4 e6 g3'],
  ['E60', "King's Indian Defense", 'd4 Nf6 c4 g6'],
  ['E70', "King's Indian Defense: Normal Variation", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6'],
  ['E90', "King's Indian Defense: Classical Variation", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3'],
  ['D80', 'Grunfeld Defense', 'd4 Nf6 c4 g6 Nc3 d5'],
  ['D85', 'Grunfeld Defense: Exchange Variation', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4'],
  ['A56', 'Benoni Defense', 'd4 Nf6 c4 c5'],
  ['A60', 'Benoni Defense: Modern', 'd4 Nf6 c4 c5 d5 e6'],
  ['A57', 'Benko Gambit', 'd4 Nf6 c4 c5 d5 b5'],

  // 1. Nf3, 1. c4 and other first moves
  ['A04', 'Reti Opening', 'Nf3'],
  ['A06', 'Reti Opening', 'Nf3 d5'],
  ['A09', 'Reti Opening', 'Nf3 d5 c4'],
  ['A05', 'Reti Opening: King\'s Indian Attack', 'Nf3 Nf6 g3'],
  ['A07', "King's Indian Attack", 'Nf3 d5 g3'],
  ['A10', 'English Opening', 'c4'],
  ['A20', "English Opening: King's English", 'c4 e5'],
  ['A22', 'English Opening: Two Knights Variation', 'c4 e5 Nc3 Nf6'],
  ['A15', 'English Opening', 'c4 Nf6'],
  ['A16', 'English Opening: Anglo-Indian Defense', 'c4 Nf6 Nc3'],
  ['A13', 'English Opening', 'c4 e6'],
  ['A30', 'English Opening: Symmetrical Variation', 'c4 c5'],
  ['A34', 'English Opening: Symmetrical Variation', 'c4 c5 Nc3'],
  ['A00', "King's Fianchetto Opening", 'g3'],
  ['A01', 'Nimzo-Larsen Attack', 'b3'],
  ['A02', "Bird's Opening", 'f4'],
  ['A00', 'Dunst Opening', 'Nc3'],
  ['A00', 'Sokolsky Opening', 'b4'],
  ['A00', "Van't Kruijs Opening", 'e3'],
  ['A00', 'Grob Opening', 'g4'],
  ['A00', "Anderssen's Opening", 'a3'],
  ['A00', 'Ware Opening', 'a4'],
  ['A00', 'Desprez Opening', 'h4'],
  ['A00', 'Clemenz Opening', 'h3'],
  ['A00', 'Mieses Opening', 'd3'],
  ['A00', 'Saragossa Opening', 'c3'],
  ['A00', 'Barnes Opening', 'f3'],
];

interface TrieNode {
  entry: { eco: string; name: string } | null;
  children: Map<string, TrieNode>;
}

function makeNode(): TrieNode {
  return { entry: null, children: new Map() };
}

function normalizeSan(san: string): string {
  return san
    .trim()
    .replace(/[!?]+$/g, '')
    .replace(/^0-0-0/, 'O-O-O')
    .replace(/^0-0/, 'O-O');
}

const ROOT: TrieNode = makeNode();

for (const [eco, name, moves] of BOOK_LINES) {
  let node = ROOT;
  for (const san of moves.split(/\s+/)) {
    const key = normalizeSan(san);
    let child = node.children.get(key);
    if (!child) {
      child = makeNode();
      node.children.set(key, child);
    }
    node = child;
  }
  node.entry = { eco, name };
}

/** The first named opening below a node, found width-first. */
function nearestName(node: TrieNode): string | null {
  if (node.entry) return node.entry.name;
  const queue: TrieNode[] = [...node.children.values()];
  for (let i = 0; i < queue.length && i < 400; i += 1) {
    const current = queue[i];
    if (current.entry) return current.entry.name;
    queue.push(...current.children.values());
  }
  return null;
}

export interface OpeningContinuation {
  san: string;
  name: string | null;
}

export interface OpeningInfo {
  eco: string;
  name: string;
  /** True when every move so far is still inside the book. */
  inBook: boolean;
  /** How many of the played moves follow the book. */
  bookPlies: number;
  /** Book moves that can come next, each with the opening it leads to. */
  next: OpeningContinuation[];
}

/** Name the opening for the played SAN moves and list what can come next. */
export function detectOpening(sans: string[]): OpeningInfo | null {
  let node = ROOT;
  let matched = 0;
  let best: { entry: { eco: string; name: string }; depth: number } | null = null;

  for (let i = 0; i < sans.length; i += 1) {
    const child = node.children.get(normalizeSan(sans[i]));
    if (!child) break;
    node = child;
    matched = i + 1;
    if (node.entry) best = { entry: node.entry, depth: matched };
  }

  if (!best) return null;

  const inBook = matched === sans.length;
  const next: OpeningContinuation[] = [];
  if (inBook) {
    let count = 0;
    for (const [san, child] of node.children) {
      if (count >= 4) break;
      next.push({ san, name: nearestName(child) });
      count += 1;
    }
  }

  return {
    eco: best.entry.eco,
    name: best.entry.name,
    inBook,
    bookPlies: matched,
    next,
  };
}

/** True when every played move is a move from the opening book. */
export function isBookMove(sans: string[]): boolean {
  if (sans.length === 0) return false;
  let node = ROOT;
  for (const san of sans) {
    const child = node.children.get(normalizeSan(san));
    if (!child) return false;
    node = child;
  }
  return true;
}
