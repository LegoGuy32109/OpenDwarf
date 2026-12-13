// @ts-check
/**
 * @typedef {{
 *   lastSequence:number,
 *   mode:"entity"|"master",
 *   reply:(message:Record<string,unknown>)=>void,
 *   resync:()=>void,
 *   setInput:(dx:number,dy:number,sequence:number,sprint:boolean)=>void,
 *   queueMove:(move:{dx:number,dy:number,sequence:number})=>void,
 *   cancelMoves:(sequence:number)=>void,
 *   setMode:(mode:"entity"|"master")=>void,
 *   publishToPeer:()=>void,
 *   publish:()=>void,
 *   enqueueAction:(message:Record<string,unknown>)=>void,
 * }} HostPeer
 */

/**
 * Called after decodeControl. Connection and movement controls require peer
 * bookkeeping. All other accepted commands go through the world's action queue.
 * @param {HostPeer} peer @param {Record<string,unknown>} message
 */
export function routeGuestControl(peer, message) {
  switch (message.type) {
    case "resync":
      peer.resync();
      return;
    case "ping":
      peer.reply({ type: "pong", id: message.id });
      return;
    case "pong":
      peer.publish();
      return;
    case "input": {
      const sequence = Number(message.sequence);
      if (sequence >= peer.lastSequence) {
        peer.setInput(
          Number(message.dx),
          Number(message.dy),
          sequence,
          message.sprint === true,
        );
      }
      return;
    }
    case "move":
      peer.queueMove({
        dx: Number(message.dx),
        dy: Number(message.dy),
        sequence: Number(message.sequence),
      });
      return;
    case "cancel": {
      const sequence = Number(message.sequence);
      if (sequence >= peer.lastSequence) peer.cancelMoves(sequence);
      return;
    }
    case "mode":
      if (message.mode === "entity" || message.mode === "master") {
        if (peer.mode !== message.mode) peer.setMode(message.mode);
        peer.publishToPeer();
      }
      return;
    default:
      peer.enqueueAction(message);
  }
}

/**
 * Sword preparation stays on the host. An accepted release changes the
 * attacker's facing, even if its swing later misses.
 * @param {unknown} type @param {boolean} accepted
 */
export function guestActionNeedsSnapshot(type, accepted) {
  switch (type) {
    case "sword-prepare":
    case "sword-aim":
    case "sword-cancel":
      return false;
    case "sword-release":
      return accepted;
    default:
      return true;
  }
}
