/**
 * Shared Chess Rules Engine & AI (works in both Browser and Node.js).
 * Supports castling, en passant, promotion, check/checkmate/stalemate,
 * threefold repetition, 50-move rule, insufficient material, SAN, FEN,
 * undo, and alpha-beta Minimax AI with piece-square tables.
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.ChessEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const PIECE_VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
  const SAN_LETTER = { p: '', n: 'N', b: 'B', r: 'R', q: 'Q', k: 'K' };

  // Piece-square tables from White's perspective (row 0 = rank 8, row 7 = rank 1)
  const PST = {
    p: [
       0,  0,  0,  0,  0,  0,  0,  0,
      50, 50, 50, 50, 50, 50, 50, 50,
      10, 10, 20, 30, 30, 20, 10, 10,
       5,  5, 10, 27, 27, 10,  5,  5,
       0,  0,  0, 24, 24,  0,  0,  0,
       5, -5,-10,  0,  0,-10, -5,  5,
       5, 10, 10,-22,-22, 10, 10,  5,
       0,  0,  0,  0,  0,  0,  0,  0
    ],
    n: [
      -50,-40,-30,-30,-30,-30,-40,-50,
      -40,-20,  0,  0,  0,  0,-20,-40,
      -30,  0, 10, 15, 15, 10,  0,-30,
      -30,  5, 15, 20, 20, 15,  5,-30,
      -30,  0, 15, 20, 20, 15,  0,-30,
      -30,  5, 10, 15, 15, 10,  5,-30,
      -40,-20,  0,  5,  5,  0,-20,-40,
      -50,-40,-30,-30,-30,-30,-40,-50
    ],
    b: [
      -20,-10,-10,-10,-10,-10,-10,-20,
      -10,  0,  0,  0,  0,  0,  0,-10,
      -10,  0,  5, 10, 10,  5,  0,-10,
      -10,  5,  5, 10, 10,  5,  5,-10,
      -10,  0, 10, 10, 10, 10,  0,-10,
      -10, 10, 10, 10, 10, 10, 10,-10,
      -10,  5,  0,  0,  0,  0,  5,-10,
      -20,-10,-10,-10,-10,-10,-10,-20
    ],
    r: [
        0,  0,  0,  0,  0,  0,  0,  0,
        5, 10, 10, 10, 10, 10, 10,  5,
       -5,  0,  0,  0,  0,  0,  0, -5,
       -5,  0,  0,  0,  0,  0,  0, -5,
       -5,  0,  0,  0,  0,  0,  0, -5,
       -5,  0,  0,  0,  0,  0,  0, -5,
       -5,  0,  0,  0,  0,  0,  0, -5,
        0,  0,  0,  6,  6,  0,  0,  0
    ],
    q: [
      -20,-10,-10, -5, -5,-10,-10,-20,
      -10,  0,  0,  0,  0,  0,  0,-10,
      -10,  0,  5,  5,  5,  5,  0,-10,
       -5,  0,  5,  5,  5,  5,  0, -5,
        0,  0,  5,  5,  5,  5,  0, -5,
      -10,  5,  5,  5,  5,  5,  0,-10,
      -10,  0,  5,  0,  0,  0,  0,-10,
      -20,-10,-10, -5, -5,-10,-10,-20
    ],
    k: [
      -30,-40,-40,-50,-50,-40,-40,-30,
      -30,-40,-40,-50,-50,-40,-40,-30,
      -30,-40,-40,-50,-50,-40,-40,-30,
      -30,-40,-40,-50,-50,-40,-40,-30,
      -20,-30,-30,-40,-40,-30,-30,-20,
      -10,-20,-20,-20,-20,-20,-20,-10,
       20, 20,  0,  0,  0,  0, 20, 20,
       20, 30, 10,  0,  0, 10, 30, 20
    ],
    k_end: [
      -50,-40,-30,-20,-20,-30,-40,-50,
      -30,-20,-10,  0,  0,-10,-20,-30,
      -30,-10, 20, 30, 30, 20,-10,-30,
      -30,-10, 30, 40, 40, 30,-10,-30,
      -30,-10, 30, 40, 40, 30,-10,-30,
      -30,-10, 20, 30, 30, 20,-10,-30,
      -30,-30,  0,  0,  0,  0,-30,-30,
      -50,-30,-30,-30,-30,-30,-30,-50
    ]
  };

  function inBounds(r, c) {
    return r >= 0 && r < 8 && c >= 0 && c < 8;
  }

  function idxToAlg(r, c) {
    return FILES[c] + (8 - r);
  }

  function algToIdx(sq) {
    if (!sq || sq.length !== 2) return null;
    const c = FILES.indexOf(sq[0]);
    const r = 8 - parseInt(sq[1], 10);
    if (!inBounds(r, c)) return null;
    return { r, c };
  }

  function oppColor(color) {
    return color === 'w' ? 'b' : 'w';
  }

  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  class ChessGame {
    constructor(fen = START_FEN) {
      this.history = [];
      this.positionCounts = {};
      this.loadFEN(fen);
    }

    reset() {
      this.history = [];
      this.positionCounts = {};
      this.loadFEN(START_FEN);
    }

    loadFEN(fen) {
      const parts = fen.trim().split(/\s+/);
      const rows = parts[0].split('/');
      this.board = Array.from({ length: 8 }, () => Array(8).fill(null));
      for (let r = 0; r < 8; r++) {
        let c = 0;
        for (const ch of rows[r]) {
          if (ch >= '1' && ch <= '8') {
            c += parseInt(ch, 10);
          } else {
            const color = ch === ch.toUpperCase() ? 'w' : 'b';
            this.board[r][c] = color + ch.toLowerCase();
            c++;
          }
        }
      }
      this.turn = parts[1] === 'b' ? 'b' : 'w';
      const cast = parts[2] || '-';
      this.castling = {
        wK: cast.includes('K'),
        wQ: cast.includes('Q'),
        bK: cast.includes('k'),
        bQ: cast.includes('q')
      };
      this.enPassant = parts[3] && parts[3] !== '-' ? algToIdx(parts[3]) : null;
      this.halfMove = parseInt(parts[4] || '0', 10);
      this.fullMove = parseInt(parts[5] || '1', 10);
      this.positionCounts = {};
      const key = this.positionKey();
      this.positionCounts[key] = 1;
    }

    positionKey() {
      let s = '';
      for (let r = 0; r < 8; r++) {
        let empty = 0;
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (!p) {
            empty++;
          } else {
            if (empty) { s += empty; empty = 0; }
            s += p[0] === 'w' ? p[1].toUpperCase() : p[1];
          }
        }
        if (empty) s += empty;
        if (r < 7) s += '/';
      }
      const cStr =
        (this.castling.wK ? 'K' : '') +
        (this.castling.wQ ? 'Q' : '') +
        (this.castling.bK ? 'k' : '') +
        (this.castling.bQ ? 'q' : '') || '-';
      const epStr = this.enPassant ? idxToAlg(this.enPassant.r, this.enPassant.c) : '-';
      return `${s} ${this.turn} ${cStr} ${epStr}`;
    }

    toFEN() {
      return `${this.positionKey()} ${this.halfMove} ${this.fullMove}`;
    }

    clone() {
      const g = new ChessGame(this.toFEN());
      g.history = this.history.map((h) => ({ ...h }));
      g.positionCounts = { ...this.positionCounts };
      return g;
    }

    findKing(color) {
      const target = color + 'k';
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          if (this.board[r][c] === target) return { r, c };
        }
      }
      return null;
    }

    isSquareAttacked(r, c, byColor) {
      // Pawn attacks
      const pawnDir = byColor === 'w' ? 1 : -1;
      const pr = r + pawnDir;
      if (inBounds(pr, c - 1) && this.board[pr][c - 1] === byColor + 'p') return true;
      if (inBounds(pr, c + 1) && this.board[pr][c + 1] === byColor + 'p') return true;

      // Knight attacks
      const kOffsets = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
      for (const [dr, dc] of kOffsets) {
        const nr = r + dr, nc = c + dc;
        if (inBounds(nr, nc) && this.board[nr][nc] === byColor + 'n') return true;
      }

      // King attacks
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr, nc = c + dc;
          if (inBounds(nr, nc) && this.board[nr][nc] === byColor + 'k') return true;
        }
      }

      // Diagonal (bishop / queen)
      const diag = [[-1,-1],[-1,1],[1,-1],[1,1]];
      for (const [dr, dc] of diag) {
        let nr = r + dr, nc = c + dc;
        while (inBounds(nr, nc)) {
          const pc = this.board[nr][nc];
          if (pc) {
            if (pc === byColor + 'b' || pc === byColor + 'q') return true;
            break;
          }
          nr += dr; nc += dc;
        }
      }

      // Straight (rook / queen)
      const ortho = [[-1,0],[1,0],[0,-1],[0,1]];
      for (const [dr, dc] of ortho) {
        let nr = r + dr, nc = c + dc;
        while (inBounds(nr, nc)) {
          const pc = this.board[nr][nc];
          if (pc) {
            if (pc === byColor + 'r' || pc === byColor + 'q') return true;
            break;
          }
          nr += dr; nc += dc;
        }
      }
      return false;
    }

    isInCheck(color = this.turn) {
      const k = this.findKing(color);
      if (!k) return false;
      return this.isSquareAttacked(k.r, k.c, oppColor(color));
    }

    generatePseudoMoves(color = this.turn) {
      const moves = [];
      const enemy = oppColor(color);
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const piece = this.board[r][c];
          if (!piece || piece[0] !== color) continue;
          const type = piece[1];

          if (type === 'p') {
            const dir = color === 'w' ? -1 : 1;
            const startRow = color === 'w' ? 6 : 1;
            const promoRow = color === 'w' ? 0 : 7;
            const nr = r + dir;
            if (inBounds(nr, c) && !this.board[nr][c]) {
              if (nr === promoRow) {
                for (const promo of ['q', 'r', 'b', 'n']) {
                  moves.push({ fromR: r, fromC: c, toR: nr, toC: c, piece, promotion: promo });
                }
              } else {
                moves.push({ fromR: r, fromC: c, toR: nr, toC: c, piece });
                const nr2 = r + dir * 2;
                if (r === startRow && !this.board[nr2][c]) {
                  moves.push({ fromR: r, fromC: c, toR: nr2, toC: c, piece, doublePush: true });
                }
              }
            }
            for (const dc of [-1, 1]) {
              const nc = c + dc;
              if (!inBounds(nr, nc)) continue;
              const target = this.board[nr][nc];
              if (target && target[0] === enemy) {
                if (nr === promoRow) {
                  for (const promo of ['q', 'r', 'b', 'n']) {
                    moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, piece, captured: target, promotion: promo });
                  }
                } else {
                  moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, piece, captured: target });
                }
              } else if (this.enPassant && this.enPassant.r === nr && this.enPassant.c === nc) {
                moves.push({
                  fromR: r, fromC: c, toR: nr, toC: nc, piece,
                  captured: enemy + 'p',
                  enPassant: true
                });
              }
            }
          } else if (type === 'n') {
            const offs = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
            for (const [dr, dc] of offs) {
              const nr = r + dr, nc = c + dc;
              if (!inBounds(nr, nc)) continue;
              const t = this.board[nr][nc];
              if (!t || t[0] === enemy) {
                moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, piece, captured: t || undefined });
              }
            }
          } else if (type === 'b' || type === 'r' || type === 'q') {
            const dirs = [];
            if (type === 'b' || type === 'q') dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
            if (type === 'r' || type === 'q') dirs.push([-1,0],[1,0],[0,-1],[0,1]);
            for (const [dr, dc] of dirs) {
              let nr = r + dr, nc = c + dc;
              while (inBounds(nr, nc)) {
                const t = this.board[nr][nc];
                if (!t) {
                  moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, piece });
                } else {
                  if (t[0] === enemy) {
                    moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, piece, captured: t });
                  }
                  break;
                }
                nr += dr; nc += dc;
              }
            }
          } else if (type === 'k') {
            for (let dr = -1; dr <= 1; dr++) {
              for (let dc = -1; dc <= 1; dc++) {
                if (dr === 0 && dc === 0) continue;
                const nr = r + dr, nc = c + dc;
                if (!inBounds(nr, nc)) continue;
                const t = this.board[nr][nc];
                if (!t || t[0] === enemy) {
                  moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, piece, captured: t || undefined });
                }
              }
            }
            // Castling
            const row = color === 'w' ? 7 : 0;
            if (r === row && c === 4 && !this.isSquareAttacked(row, 4, enemy)) {
              if (this.castling[color + 'K'] &&
                  !this.board[row][5] && !this.board[row][6] &&
                  this.board[row][7] === color + 'r' &&
                  !this.isSquareAttacked(row, 5, enemy) &&
                  !this.isSquareAttacked(row, 6, enemy)) {
                moves.push({ fromR: row, fromC: 4, toR: row, toC: 6, piece, castle: 'K' });
              }
              if (this.castling[color + 'Q'] &&
                  !this.board[row][3] && !this.board[row][2] && !this.board[row][1] &&
                  this.board[row][0] === color + 'r' &&
                  !this.isSquareAttacked(row, 3, enemy) &&
                  !this.isSquareAttacked(row, 2, enemy)) {
                moves.push({ fromR: row, fromC: 4, toR: row, toC: 2, piece, castle: 'Q' });
              }
            }
          }
        }
      }
      return moves;
    }

    applyRawMove(move) {
      const prev = {
        boardFrom: this.board[move.fromR][move.fromC],
        boardTo: this.board[move.toR][move.toC],
        castling: { ...this.castling },
        enPassant: this.enPassant ? { ...this.enPassant } : null,
        halfMove: this.halfMove,
        fullMove: this.fullMove,
        turn: this.turn,
        epCaptured: null
      };

      const color = move.piece[0];
      const type = move.piece[1];

      this.board[move.fromR][move.fromC] = null;

      if (move.enPassant) {
        prev.epCaptured = this.board[move.fromR][move.toC];
        this.board[move.fromR][move.toC] = null;
      }

      if (move.castle === 'K') {
        this.board[move.toR][5] = this.board[move.toR][7];
        this.board[move.toR][7] = null;
      } else if (move.castle === 'Q') {
        this.board[move.toR][3] = this.board[move.toR][0];
        this.board[move.toR][0] = null;
      }

      this.board[move.toR][move.toC] = move.promotion ? color + move.promotion : move.piece;

      // Update castling rights
      if (type === 'k') {
        this.castling[color + 'K'] = false;
        this.castling[color + 'Q'] = false;
      }
      if (move.fromR === 7 && move.fromC === 0) this.castling.wQ = false;
      if (move.fromR === 7 && move.fromC === 7) this.castling.wK = false;
      if (move.fromR === 0 && move.fromC === 0) this.castling.bQ = false;
      if (move.fromR === 0 && move.fromC === 7) this.castling.bK = false;
      if (move.toR === 7 && move.toC === 0) this.castling.wQ = false;
      if (move.toR === 7 && move.toC === 7) this.castling.wK = false;
      if (move.toR === 0 && move.toC === 0) this.castling.bQ = false;
      if (move.toR === 0 && move.toC === 7) this.castling.bK = false;

      // En passant square
      if (move.doublePush) {
        this.enPassant = { r: (move.fromR + move.toR) / 2, c: move.fromC };
      } else {
        this.enPassant = null;
      }

      this.halfMove = (type === 'p' || move.captured) ? 0 : this.halfMove + 1;
      if (color === 'b') this.fullMove++;
      this.turn = oppColor(color);
      return prev;
    }

    revertRawMove(move, prev) {
      this.turn = prev.turn;
      this.castling = prev.castling;
      this.enPassant = prev.enPassant;
      this.halfMove = prev.halfMove;
      this.fullMove = prev.fullMove;

      this.board[move.fromR][move.fromC] = prev.boardFrom;
      this.board[move.toR][move.toC] = prev.boardTo;

      if (move.enPassant) {
        this.board[move.fromR][move.toC] = prev.epCaptured;
      }
      if (move.castle === 'K') {
        this.board[move.toR][7] = this.board[move.toR][5];
        this.board[move.toR][5] = null;
      } else if (move.castle === 'Q') {
        this.board[move.toR][0] = this.board[move.toR][3];
        this.board[move.toR][3] = null;
      }
    }

    getLegalMoves(color = this.turn) {
      const pseudo = this.generatePseudoMoves(color);
      const legal = [];
      for (const m of pseudo) {
        const prev = this.applyRawMove(m);
        if (!this.isInCheck(color)) {
          legal.push(m);
        }
        this.revertRawMove(m, prev);
      }
      return legal;
    }

    getLegalMovesFrom(r, c) {
      const piece = this.board[r][c];
      if (!piece || piece[0] !== this.turn) return [];
      return this.getLegalMoves(this.turn).filter((m) => m.fromR === r && m.fromC === c);
    }

    buildSAN(move, allLegal) {
      if (move.castle === 'K') return 'O-O';
      if (move.castle === 'Q') return 'O-O-O';
      const type = move.piece[1];
      let san = SAN_LETTER[type];
      if (type !== 'p') {
        const same = allLegal.filter(
          (m) => m.piece === move.piece && m.toR === move.toR && m.toC === move.toC &&
                 (m.fromR !== move.fromR || m.fromC !== move.fromC)
        );
        if (same.length > 0) {
          const sameFile = same.some((m) => m.fromC === move.fromC);
          const sameRank = same.some((m) => m.fromR === move.fromR);
          if (!sameFile) san += FILES[move.fromC];
          else if (!sameRank) san += (8 - move.fromR);
          else san += FILES[move.fromC] + (8 - move.fromR);
        }
      } else if (move.captured) {
        san += FILES[move.fromC];
      }
      if (move.captured) san += 'x';
      san += idxToAlg(move.toR, move.toC);
      if (move.promotion) san += '=' + move.promotion.toUpperCase();
      return san;
    }

    makeMove(from, to, promotion = null) {
      const f = typeof from === 'string' ? algToIdx(from) : from;
      const t = typeof to === 'string' ? algToIdx(to) : to;
      if (!f || !t) return null;

      const allLegal = this.getLegalMoves(this.turn);
      const match = allLegal.find((m) =>
        m.fromR === f.r && m.fromC === f.c &&
        m.toR === t.r && m.toC === t.c &&
        (!m.promotion || (promotion ? m.promotion === promotion.toLowerCase() : m.promotion === 'q'))
      );
      if (!match) return null;

      let san = this.buildSAN(match, allLegal);
      const prev = this.applyRawMove(match);

      const inCheck = this.isInCheck(this.turn);
      const oppLegal = this.getLegalMoves(this.turn);
      if (inCheck) {
        san += oppLegal.length === 0 ? '#' : '+';
      }

      const key = this.positionKey();
      this.positionCounts[key] = (this.positionCounts[key] || 0) + 1;

      const record = {
        ...match,
        from: idxToAlg(match.fromR, match.fromC),
        to: idxToAlg(match.toR, match.toC),
        san,
        inCheck,
        prev,
        posKey: key
      };
      this.history.push(record);
      return record;
    }

    undo() {
      const last = this.history.pop();
      if (!last) return null;
      if (this.positionCounts[last.posKey]) {
        this.positionCounts[last.posKey]--;
        if (this.positionCounts[last.posKey] <= 0) delete this.positionCounts[last.posKey];
      }
      this.revertRawMove(last, last.prev);
      return last;
    }

    isInsufficientMaterial() {
      const pieces = [];
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (p && p[1] !== 'k') pieces.push({ p, r, c });
        }
      }
      if (pieces.length === 0) return true;
      if (pieces.length === 1 && (pieces[0].p[1] === 'b' || pieces[0].p[1] === 'n')) return true;
      if (pieces.length === 2 &&
          pieces[0].p[1] === 'b' && pieces[1].p[1] === 'b' &&
          pieces[0].p[0] !== pieces[1].p[0]) {
        const sq0 = (pieces[0].r + pieces[0].c) % 2;
        const sq1 = (pieces[1].r + pieces[1].c) % 2;
        if (sq0 === sq1) return true;
      }
      return false;
    }

    getStatus() {
      const legal = this.getLegalMoves(this.turn);
      const inCheck = this.isInCheck(this.turn);
      const key = this.positionKey();

      if (legal.length === 0) {
        if (inCheck) {
          return {
            over: true,
            result: this.turn === 'w' ? 'b' : 'w',
            reason: 'checkmate',
            inCheck: true
          };
        }
        return { over: true, result: 'draw', reason: 'stalemate', inCheck: false };
      }
      if (this.halfMove >= 100) {
        return { over: true, result: 'draw', reason: 'fifty_move', inCheck };
      }
      if ((this.positionCounts[key] || 0) >= 3) {
        return { over: true, result: 'draw', reason: 'repetition', inCheck };
      }
      if (this.isInsufficientMaterial()) {
        return { over: true, result: 'draw', reason: 'insufficient', inCheck };
      }
      return { over: false, result: null, reason: null, inCheck };
    }

    getCaptured() {
      const initial = {
        w: { p: 8, n: 2, b: 2, r: 2, q: 1 },
        b: { p: 8, n: 2, b: 2, r: 2, q: 1 }
      };
      const present = {
        w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
        b: { p: 0, n: 0, b: 0, r: 0, q: 0 }
      };
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const pc = this.board[r][c];
          if (pc && pc[1] !== 'k') present[pc[0]][pc[1]]++;
        }
      }
      const order = ['q', 'r', 'b', 'n', 'p'];
      const capturedByWhite = [];
      const capturedByBlack = [];
      let wMat = 0, bMat = 0;
      for (const t of order) {
        wMat += present.w[t] * PIECE_VALUES[t];
        bMat += present.b[t] * PIECE_VALUES[t];
        const missB = Math.max(0, initial.b[t] - present.b[t]);
        const missW = Math.max(0, initial.w[t] - present.w[t]);
        for (let i = 0; i < missB; i++) capturedByWhite.push('b' + t);
        for (let i = 0; i < missW; i++) capturedByBlack.push('w' + t);
      }
      return {
        byWhite: capturedByWhite,
        byBlack: capturedByBlack,
        advantage: Math.round((wMat - bMat) / 100)
      };
    }

    evaluate() {
      let totalMaterial = 0;
      let score = 0;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const pc = this.board[r][c];
          if (!pc) continue;
          const t = pc[1];
          if (t !== 'k') totalMaterial += PIECE_VALUES[t];
        }
      }
      const endgame = totalMaterial < 2600;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const pc = this.board[r][c];
          if (!pc) continue;
          const color = pc[0];
          const t = pc[1];
          const tableKey = (t === 'k' && endgame) ? 'k_end' : t;
          const pstRow = color === 'w' ? r : 7 - r;
          const val = PIECE_VALUES[t] + PST[tableKey][pstRow * 8 + c];
          score += color === 'w' ? val : -val;
        }
      }
      return score;
    }
  }

  // Move ordering for faster alpha-beta pruning
  function scoreMove(m) {
    let s = 0;
    if (m.captured) {
      s += 1000 + PIECE_VALUES[m.captured[1]] * 10 - PIECE_VALUES[m.piece[1]];
    }
    if (m.promotion) s += 800 + PIECE_VALUES[m.promotion];
    if (m.castle) s += 120;
    // Slight center bonus
    const cd = Math.abs(3.5 - m.toC) + Math.abs(3.5 - m.toR);
    s += (7 - cd) * 2;
    return s;
  }

  function quiescence(game, alpha, beta, maximizing, depthLeft) {
    const standPat = game.evaluate();
    if (depthLeft <= 0) return standPat;
    if (maximizing) {
      if (standPat >= beta) return beta;
      if (standPat > alpha) alpha = standPat;
      const caps = game.getLegalMoves('w').filter((m) => m.captured || m.promotion);
      caps.sort((a, b) => scoreMove(b) - scoreMove(a));
      for (const m of caps) {
        const prev = game.applyRawMove(m);
        const val = quiescence(game, alpha, beta, false, depthLeft - 1);
        game.revertRawMove(m, prev);
        if (val >= beta) return beta;
        if (val > alpha) alpha = val;
      }
      return alpha;
    } else {
      if (standPat <= alpha) return alpha;
      if (standPat < beta) beta = standPat;
      const caps = game.getLegalMoves('b').filter((m) => m.captured || m.promotion);
      caps.sort((a, b) => scoreMove(b) - scoreMove(a));
      for (const m of caps) {
        const prev = game.applyRawMove(m);
        const val = quiescence(game, alpha, beta, true, depthLeft - 1);
        game.revertRawMove(m, prev);
        if (val <= alpha) return alpha;
        if (val < beta) beta = val;
      }
      return beta;
    }
  }

  function minimax(game, depth, alpha, beta, maximizing, useQ) {
    const color = maximizing ? 'w' : 'b';
    const moves = game.getLegalMoves(color);
    if (moves.length === 0) {
      if (game.isInCheck(color)) {
        return maximizing ? -50000 - depth : 50000 + depth;
      }
      return 0; // Stalemate
    }
    if (depth === 0) {
      return useQ ? quiescence(game, alpha, beta, maximizing, 2) : game.evaluate();
    }
    moves.sort((a, b) => scoreMove(b) - scoreMove(a));

    if (maximizing) {
      let best = -Infinity;
      for (const m of moves) {
        const prev = game.applyRawMove(m);
        const val = minimax(game, depth - 1, alpha, beta, false, useQ);
        game.revertRawMove(m, prev);
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (beta <= alpha) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (const m of moves) {
        const prev = game.applyRawMove(m);
        const val = minimax(game, depth - 1, alpha, beta, true, useQ);
        game.revertRawMove(m, prev);
        if (val < best) best = val;
        if (best < beta) beta = best;
        if (beta <= alpha) break;
      }
      return best;
    }
  }

  function findBestMove(game, level = 2) {
    const maximizing = game.turn === 'w';
    const moves = game.getLegalMoves(game.turn);
    if (moves.length === 0) return null;

    if (level === 1) {
      // Easy: mix of decent 1-ply moves & gentle randomness
      moves.sort((a, b) => scoreMove(b) - scoreMove(a));
      const scored = moves.map((m) => {
        const prev = game.applyRawMove(m);
        const val = game.evaluate() + (Math.random() - 0.5) * 260;
        game.revertRawMove(m, prev);
        return { m, val };
      });
      scored.sort((a, b) => (maximizing ? b.val - a.val : a.val - b.val));
      const pickPool = Math.min(3, scored.length);
      const picked = scored[Math.floor(Math.random() * pickPool)].m;
      return {
        ...picked,
        from: idxToAlg(picked.fromR, picked.fromC),
        to: idxToAlg(picked.toR, picked.toC)
      };
    }

    const depth = level >= 3 ? 3 : 2;
    const useQ = level >= 3;
    // Shuffle first so genuinely equal-strength moves (e.g. Nf3 vs Nc3) vary naturally
    for (let i = moves.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [moves[i], moves[j]] = [moves[j], moves[i]];
    }
    moves.sort((a, b) => scoreMove(b) - scoreMove(a));

    let bestMove = moves[0];
    let bestVal = maximizing ? -Infinity : Infinity;
    let alpha = -Infinity;
    let beta = Infinity;

    for (const m of moves) {
      const prev = game.applyRawMove(m);
      const val = minimax(game, depth - 1, alpha, beta, !maximizing, useQ);
      game.revertRawMove(m, prev);
      if (maximizing) {
        if (val > bestVal) { bestVal = val; bestMove = m; }
        if (val > alpha) alpha = val;
      } else {
        if (val < bestVal) { bestVal = val; bestMove = m; }
        if (val < beta) beta = val;
      }
    }

    return {
      ...bestMove,
      from: idxToAlg(bestMove.fromR, bestMove.fromC),
      to: idxToAlg(bestMove.toR, bestMove.toC)
    };
  }

  return {
    ChessGame,
    findBestMove,
    idxToAlg,
    algToIdx,
    START_FEN,
    FILES,
    PIECE_VALUES
  };
});
