// Shared state of the slum causeway's drawbridge: the container ship asks for it to open, the
// bridge lifts once no car is on the span, cars wait at the line while it is up.
export const drawbridge = {
  /** 0 closed, 1 fully up. */
  open: 0,
  /** A ship is coming and wants the bridge up. */
  wanted: false,
  /** Cars are still on the span: the bridge waits for them before lifting. */
  occupied: false,
};

/** True while cars must wait: the bridge is moving, up, or about to lift. */
export const bridgeBlocked = () => drawbridge.wanted || drawbridge.open > 0.001;
