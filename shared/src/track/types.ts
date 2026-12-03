export type GateKind = 'start' | 'checkpoint' | 'finish';

interface PieceBase {
  /** Gate placed at the start of this piece. */
  gate?: GateKind;
}

export type PieceDef = PieceBase &
  (
    | { type: 'straight'; length: number }
    /** angle in degrees, bank in degrees (rolls toward the inside of the turn, peaks mid-curve). */
    | { type: 'curve'; radius: number; angle: number; dir: 'left' | 'right'; bank?: number }
    /** Smooth S-shaped climb (positive height) or descent (negative height) over a horizontal length. */
    | { type: 'ramp'; length: number; height: number }
    /** Curved lip that ends pitched up by `pitch` degrees. Follow with a gap. */
    | { type: 'kicker'; length: number; pitch: number }
    /** Empty space. The next piece starts `length` ahead (level) and `drop` lower. */
    | { type: 'gap'; length: number; drop: number }
    /** Full vertical loop; exits shifted sideways by `offset` (positive = right). */
    | { type: 'loop'; radius: number; offset: number }
  );

export type PieceType = PieceDef['type'];

export interface TrackDef {
  id: string;
  name: string;
  roadWidth: number;
  wallHeight: number;
  pieces: PieceDef[];
}
