/*
 * The WebRTC connection and the transfer of files and text over its data channel.
 * Files travel directly between the two devices, encrypted by WebRTC (DTLS); no server
 * ever stores them. Without a relay (TURN) server some strict networks can't connect –
 * the UI then says so.
 */
import { CHUNK, MAX_BESTAND, leesControl, stukken, type Control } from "./protocol";
import { randomId } from "./crypto";

// Public STUN servers: only used to discover how the devices can reach each other.
const ICE: RTCIceServer[] = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];

/** Waits until the browser has gathered its connection candidates (non-trickle: one offer/answer each). */
function verzameld(pc: RTCPeerConnection, maxMs = 4000): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((klaar) => {
    const t = setTimeout(klaar, maxMs); // enough candidates by then in practice
    pc.addEventListener("icegatheringstatechange", () => {
      if (pc.iceGatheringState === "complete") { clearTimeout(t); klaar(); }
    });
  });
}

export interface Inkomend { id: string; naam: string; grootte: number; type: string; ontvangen: number; delen: ArrayBuffer[] }

export interface Gebeurtenissen {
  open(): void;
  dicht(): void;
  hoi(apparaat: string): void;
  tekst(tekst: string): void;
  ontvangstStart(b: Inkomend): void;
  ontvangstVoortgang(b: Inkomend): void;
  ontvangen(b: Inkomend, blob: Blob): void;
  verzendVoortgang(id: string, verzonden: number): void;
  verzonden(id: string): void;
  gestopt(id: string): void;
}

export class Verbinding {
  readonly pc = new RTCPeerConnection({ iceServers: ICE });
  private kanaal!: RTCDataChannel;
  private inkomend: Inkomend | null = null;
  private wachtrij: { id: string; bestand: File }[] = [];
  private bezig = false;
  private gestopt = new Set<string>();

  private constructor(private ev: Gebeurtenissen) {
    this.pc.addEventListener("connectionstatechange", () => {
      if (["failed", "closed", "disconnected"].includes(this.pc.connectionState)) this.ev.dicht();
    });
  }

  /** Host side: creates the channel and the offer (SDP). */
  static async host(ev: Gebeurtenissen): Promise<{ v: Verbinding; aanbod: string }> {
    const v = new Verbinding(ev);
    v.koppel(v.pc.createDataChannel("drop", { ordered: true }));
    await v.pc.setLocalDescription(await v.pc.createOffer());
    await verzameld(v.pc);
    return { v, aanbod: JSON.stringify(v.pc.localDescription) };
  }

  /** Guest side: answers the host's offer. */
  static async gast(aanbod: string, ev: Gebeurtenissen): Promise<{ v: Verbinding; antwoord: string }> {
    const v = new Verbinding(ev);
    v.pc.addEventListener("datachannel", (e) => v.koppel(e.channel));
    await v.pc.setRemoteDescription(JSON.parse(aanbod));
    await v.pc.setLocalDescription(await v.pc.createAnswer());
    await verzameld(v.pc);
    return { v, antwoord: JSON.stringify(v.pc.localDescription) };
  }

  /** Host: completes the connection with the guest's answer. */
  async neemAntwoord(antwoord: string) {
    if (this.pc.signalingState === "have-local-offer") await this.pc.setRemoteDescription(JSON.parse(antwoord));
  }

  private koppel(k: RTCDataChannel) {
    this.kanaal = k;
    k.binaryType = "arraybuffer";
    k.bufferedAmountLowThreshold = 256 * 1024;
    k.onopen = () => this.ev.open();
    k.onclose = () => this.ev.dicht();
    k.onmessage = (e) => (typeof e.data === "string" ? this.control(e.data) : this.stuk(e.data as ArrayBuffer));
  }

  private stuur(c: Control) { this.kanaal.send(JSON.stringify(c)); }

  /* ------------------------------------------------ receiving */

  private control(raw: string) {
    const c = leesControl(raw);
    if (!c) return;
    switch (c.t) {
      case "hoi": this.ev.hoi(c.apparaat); break;
      case "tekst": this.ev.tekst(c.tekst); break;
      case "bestand":
        this.inkomend = { id: c.id, naam: c.naam, grootte: c.grootte, type: c.type, ontvangen: 0, delen: [] };
        this.ev.ontvangstStart(this.inkomend);
        if (c.grootte === 0) this.rondAf(); // empty file: nothing more will come
        break;
      case "klaar":
        if (this.inkomend?.id === c.id && this.inkomend.ontvangen >= this.inkomend.grootte) this.rondAf();
        break;
      case "stop":
        if (this.inkomend?.id === c.id) this.inkomend = null;
        this.wachtrij = this.wachtrij.filter((w) => w.id !== c.id);
        this.gestopt.add(c.id);
        this.ev.gestopt(c.id);
        break;
    }
  }

  private stuk(data: ArrayBuffer) {
    const b = this.inkomend;
    if (!b) return; // data without an announced file: ignore
    b.delen.push(data);
    b.ontvangen += data.byteLength;
    if (b.ontvangen > b.grootte) { this.annuleer(b.id); return; } // more than announced: refuse
    this.ev.ontvangstVoortgang(b);
    if (b.ontvangen === b.grootte) this.rondAf();
  }

  private rondAf() {
    const b = this.inkomend;
    if (!b) return;
    this.inkomend = null;
    this.ev.ontvangen(b, new Blob(b.delen, { type: b.type }));
    b.delen = [];
  }

  /* ------------------------------------------------ sending */

  hoi(apparaat: string) { this.stuur({ t: "hoi", apparaat }); }

  stuurTekst(tekst: string) { this.stuur({ t: "tekst", tekst }); }

  /** Queues files; they go one after the other. Returns their ids for the UI. */
  stuurBestanden(bestanden: File[]): { id: string; bestand: File }[] {
    const nieuw = bestanden.filter((f) => f.size <= MAX_BESTAND).map((bestand) => ({ id: randomId(9), bestand }));
    this.wachtrij.push(...nieuw);
    void this.verwerk();
    return nieuw;
  }

  annuleer(id: string) {
    this.gestopt.add(id);
    this.wachtrij = this.wachtrij.filter((w) => w.id !== id);
    if (this.inkomend?.id === id) this.inkomend = null;
    if (this.kanaal?.readyState === "open") this.stuur({ t: "stop", id });
    this.ev.gestopt(id);
  }

  private async verwerk() {
    if (this.bezig) return;
    this.bezig = true;
    try {
      while (this.wachtrij.length && this.kanaal.readyState === "open") {
        const { id, bestand } = this.wachtrij.shift()!;
        this.stuur({ t: "bestand", id, naam: bestand.name, grootte: bestand.size, type: bestand.type });
        for (const [start, eind] of stukken(bestand.size, CHUNK)) {
          if (this.gestopt.has(id) || this.kanaal.readyState !== "open") break;
          // Backpressure: don't flood the channel's buffer (that would freeze slow phones)
          if (this.kanaal.bufferedAmount > 1024 * 1024) await this.leeggelopen();
          this.kanaal.send(await bestand.slice(start, eind).arrayBuffer());
          this.ev.verzendVoortgang(id, eind);
        }
        if (!this.gestopt.has(id) && this.kanaal.readyState === "open") {
          this.stuur({ t: "klaar", id });
          this.ev.verzonden(id);
        }
      }
    } finally { this.bezig = false; }
  }

  private leeggelopen(): Promise<void> {
    return new Promise((klaar) => this.kanaal.addEventListener("bufferedamountlow", () => klaar(), { once: true }));
  }

  sluit() { try { this.kanaal?.close(); } catch { /* */ } this.pc.close(); }
}
