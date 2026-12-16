import { newCorner, newShaft, newBody, contact, suspension, transmit, actuate, impact as collideBody } from './kernel.js';
// Ajoneuvofysiikka: nelipyöräinen jäykkä kappale tasossa, rengasmalli yhdistetylle
// luistolle, kuormansiirto, voimansiirto ja luistonestollinen tasauspyörästö.
//
// Koordinaatisto: Y = ylös, Z = auton etusuunta, X = sivuttaisakseli. yaw kiertää
// Y-akselin ympäri oikeakätisesti, joten etusuunta maailmassa on (sin yaw, cos yaw).
// HUOM: oikeakätisessä kehyksessä paikallinen +X on auton VASEMMALLA. Fysiikka on
// peilisymmetrinen ja sisäisesti johdonmukainen, joten pelaajan ohjaus käännetään
// kerran step():ssä - älä kumoa sitä ilman että käyt koko kehyksen läpi.

import { torqueAt } from './cars.js';

const G = 9.81;
const AIR = 1.225;

// Rengaskäyrän huippuluisto. Pitkittäissuunnassa rengas saavuttaa maksimin pienemmällä
// luistolla kuin sivuttain - siksi erilliset normalisoinnit.
const PEAK_LONG = 0.13;
// Kaksi rengassarjaa.
//
// DRIFT on vanhan driftin ja vanhan pidon puolivali: rengas luistaa yha, mutta
// hallitummin kuin ennen. Kulman saa auki kaasulla eika auto putoa kasista heti.
//
// PITO ei ole "enemman pitoa" vaan eri ajoneuvo. Pelkka korkeampi kitka ei riita
// estamaan driftia - riittavan kaasun ja kasijarrun kanssa mika tahansa rengas
// irtoaa - joten pidossa on kolme asiaa yhdessa:
//   1. tail lahes 1: rengas ei menta pitoaan kylläisenä, joten kulma ei jaa auki
//   2. taka selvasti etua pitavampi: auto aliohjaa eika yliohjaa
//   3. elektroniikka (tcs + esp), joka leikkaa vaannon ja vaimentaa sivuluiston
// Kohta 3 on se joka tekee driftaamisesta oikeasti mahdotonta, ei kohdat 1-2.
export const TIRE_SETS = {
  // Taka hieman etua pehmeampi. Mitattuna tama tuplaa huonoimman auton
  // kulmanpitoajan (1,0 s -> 2,2 s): auto lahtee kiertymaan ennustettavasti
  // eika nappaa takaisin suoraan kesken liu'un. Muut rengaskayran parametrit
  // mitattiin lapi 30 yhdistelman pyyhkaisylla eivatka ne liikuttaneet
  // keskikulmaa kuin asteen tai kaksi - siksi ne jaavat ennalleen.
  drift: { name: 'DRIFT', front: 1.05, rear: 1.008, tail: 0.81, peakLat: 0.19 },
  grip: {
    name: 'PITO', front: 1.08, rear: 1.34, tail: 0.985, peakLat: 0.15,
    tcs: 0.08,      // vetoluiston raja: yli taman vaanto leikkautuu
    espSlip: 0.10,  // rad (~5,7 astetta) korin sivuluistoa ennen puuttumista
    espYaw: 6.0,    // kulmaa vastustava momentti
    // Kiertymisnopeuden suora vaimennus. Tama on se osa joka oikeasti pysayttaa
    // spinnin: pelkka kulmaa vastustava momentti tuli mitattuna liian myohaan,
    // ja auto ehti 82 asteeseen ennen kuin se palautui.
    espDamp: 4.0,
    // Kasijarru on ainoa tapa, jolla mitattu auto sai kisarenkailla kulmaa auki.
    // Kisarenkailla se toimii kuin oikea seisontajarru: jarruttaa, muttei riita
    // irrottamaan takaa. Ilman tata pitomoodissa sai 90 asteen liu'un.
    handbrake: 0.34,
    handbrakeMu: 1.0,
    // Lukkiutumisenesto koskee kisarenkailla myos kasijarrua. Se on ainoa keino:
    // lukkiutunut takapyora menettaa sivuttaispidon riippumatta siita kuinka
    // pitava rengas on, koska kitkaympyra kaantyy kokonaan pitkittaissuuntaan.
    absAlways: true
  }
};

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }


export const WHEEL_FL = 0, WHEEL_FR = 1, WHEEL_RL = 2, WHEEL_RR = 3;

class Wheel {
  constructor(px, pz, front) {
    this.px = px; this.pz = pz; this.front = front;
    this.steer = 0;
    this.omega = 0;
    this.load = 3000;
    this.fx = 0; this.fy = 0;
    this.slipRatio = 0;
    this.slipAngle = 0;
    this.slipSpeed = 0;      // liukuman nopeus m/s - savun ja äänen lähde
    this.saturation = 0;     // 1 = renkaan pidon huippu, yli sen liu'utaan
    this.grip = 1;           // alustan kitkakerroin renkaan alla
    this.spin = 0;           // visuaalinen pyörimiskulma
    this.compression = 0.5;  // jousen puristus 0..1
    this.onRoad = true;
  }
}

export class Vehicle {
  constructor(spec) {
    this.setSpec(spec);
    this.reset(0, 0, 0);
  }

  setSpec(spec) {
    this.spec = spec;
    const halfTrack = spec.trackWidth * 0.5;
    this.wheels = [
      new Wheel(-halfTrack, spec.cgToFront, true),
      new Wheel(halfTrack, spec.cgToFront, true),
      new Wheel(-halfTrack, -spec.cgToRear, false),
      new Wheel(halfTrack, -spec.cgToRear, false)
    ];
  }

  reset(x, z, yaw) {
    this.x = x; this.z = z; this.y = 0;
    this.vx = 0; this.vz = 0;
    this.yaw = yaw; this.yawRate = 0;
    this.steerAngle = 0;
    this.gear = 1;
    this.rpm = this.spec.idle;
    this.clutch = 0;
    this.prevClutch = 0;
    this.shiftTimer = 0;
    this.limiterTimer = 0;
    this.backfire = 0;
    this.accelLong = 0; this.accelLat = 0;
    this.pitch = 0; this.roll = 0;
    this.damage = 0;
    this.components = newBody();
    this.power = newShaft();
    this.power.rpm = this.rpm;
    this.oldRatio = this.driveRatio;
    this.switches = this.switches & (32|64);
    this.rain ??= 0;
    this.shiftTime = 0.16;
    this.ventPeak = 0;
    this.crashId = 0;
    this.elapsed = 0;
    this.resetId = (this.resetId || 0) + 1;
    this.vLon = 0;
    this.gearedRpm = 0;
    for (const w of this.wheels) Object.assign(w,newCorner(),{compression:0.5,steer:0,slipRatio:0,slipAngle:0,saturation:0});
    this.tireMode = this.tireMode || 'drift';
    this.lastImpact = 0;
    this.frameImpact = 0;
    this.airTime = 0;
    for (const w of this.wheels) { w.omega = 0; w.spin = 0; w.fx = 0; w.fy = 0; w.slipSpeed = 0; }
  }

  get speed() { return Math.hypot(this.vx, this.vz); }
  get speedKmh() { return this.speed * 3.6; }
  get forwardX() { return Math.sin(this.yaw); }
  get forwardZ() { return Math.cos(this.yaw); }

  // Sivuluistokulma: kulma auton nokan ja todellisen kulkusuunnan välillä.
  get sideSlip() {
    const s = this.speed;
    if (s < 1.2) return 0;
    const c = Math.cos(this.yaw), sn = Math.sin(this.yaw);
    const lat = this.vx * c - this.vz * sn;
    const lon = this.vx * sn + this.vz * c;
    return Math.atan2(lat, Math.abs(lon));
  }

  get driveRatio() {
    const g = this.gear;
    if (g === 0) return 0;
    if (g < 0) return -3.35 * this.spec.finalDrive;
    return this.spec.gears[g - 1] * this.spec.finalDrive;
  }

  shiftUp() {
    if (this.gear < this.spec.gears.length && this.shiftTimer <= 0) {
      this.oldRatio = this.driveRatio;
      this.gear = this.gear <= 0 ? 1 : this.gear + 1;
      this.shiftTimer = this.shiftTime = this.dual ? 0.096 : 0.21;
    }
  }

  shiftDown() {
    if (this.shiftTimer > 0) return;
    this.oldRatio = this.driveRatio;
    if (this.gear > 1) { this.gear--; this.shiftTimer = this.shiftTime = this.dual ? 0.11 : 0.19; }
    else if (this.gear === 1 && this.speed < 3) { this.gear = -1; this.oldRatio=this.driveRatio; this.shiftTimer = this.shiftTime = 0.2; }
    else if (this.gear === 0) { this.gear = -1; }
  }

  update(dt, input, world) {
    // Enintään 2 ms:n askel pitää rengasmallin vakaana myös 30 fps:llä.
    if (!(dt>0)) return;
    this.dual = Boolean(input.autoGear);
    this.winter = world?.def?.surface === 'snow';
    this.elapsed += dt;
    if (this.speed > 0.65) this.switches &= ~15;
    actuate(this.components,dt,this.switches,this.speed,input.brake,this.rain);
    const steps = Math.max(1, Math.min(50, Math.ceil(dt / 0.002)));
    const h = dt / steps;
    // Törmäys tarkistetaan jokaisen aliaskeleen jälkeen, ei kerran ruudussa. Muuten
    // auto ehtisi hitaalla ruudunpäivityksellä liikkua seinän läpi yhdessä hypyssä.
    for (let i = 0; i < steps; i++) {
      this.step(h, input, world);
      if (world && world.collide) {
        const hit = world.collide(this);
        if (hit > this.frameImpact) this.frameImpact = hit;
      }
    }
    // Vaihtaminen tapahtuu kerran ruudussa, ei joka aliaskeleella - muuten automaatti
    // ehtisi vaihtaa läpi koko laatikon yhden ruudun aikana.
    if (input.autoGear) this.autoShift(input);
    this.updateVisuals(dt);
  }

  // Kovin osuma tämän ruudun aikana; main lukee ja nollaa sen efektejä varten.
  takeImpact() { const v = this.frameImpact; this.frameImpact = 0; return v; }

  step(h, input, world) {
    const spec = this.spec;
    const speed = this.speed;
    const tires = TIRE_SETS[this.tireMode] || TIRE_SETS.drift;

    // --- ohjaus -------------------------------------------------------------
    // HUOM kääntömerkki: oikeakätisessä Y-ylös -koordinaatistossa +Z:aan katsovan
    // kappaleen paikallinen +X osoittaa sen VASEMMALLE, ei oikealle. Fysiikka on
    // sisäisesti johdonmukainen tässä kehyksessä (ja peilisymmetrinen), joten
    // pelaajan ohjaus käännetään kerran tässä - silloin D kääntää ruudulla oikealle.
    let target = -input.steer * spec.maxSteer;
    if (input.assist > 0 && speed > 4) {
      // Vastaohjausapu on turvaverkko, ei autopilotti: se lisää vastaohjausta vasta kun
      // kulma ylittää noin 30 astetta. Alle sen pelaaja saa driftata täysin itse.
      const beta = this.sideSlip;
      const excess = Math.abs(beta) - 0.52;
      if (excess > 0) {
        const help = Math.sign(beta) * Math.min(spec.maxSteer, excess * 2.4);
        target = clamp(target + help * input.assist, -spec.maxSteer, spec.maxSteer);
      }
    }
    // Ratti kääntyy nopeammin paikallaan kuin vauhdissa (rengaskuorma ja hydrauliikka).
    const steerRate = (5.6 - Math.min(2.4, speed * 0.045)) * (1 + input.steerBoost * 0.6);
    const d = target - this.steerAngle;
    const maxD = steerRate * h;
    this.steerAngle += clamp(d, -maxD, maxD);

    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const vLat = this.vx * cy - this.vz * sy;
    const vLon = this.vx * sy + this.vz * cy;
    this.vLon = vLon;

    // Ajonvakautus. Korin sivuluisto lasketaan tassa, jotta samaa lukua voidaan
    // kayttaa seka vaannon leikkaukseen etta vaimentavaan momenttiin alempana.
    let espOver = 0;
    if (tires.espSlip !== undefined && speed > 3) {
      espOver = Math.max(0, Math.abs(Math.atan2(vLat, Math.abs(vLon) + 0.5)) - tires.espSlip);
      this.espActive = espOver > 0;
    } else {
      this.espActive = false;
    }
    this.espSign = Math.sign(vLat);

    // Peruutusvaihteella pedaalit vaihtavat roolia: jarru antaa kaasua taaksepäin.
    // Näin sama S-näppäin sekä jarruttaa että peruuttaa, kuten pelaajat odottavat.
    const rev = this.gear < 0;
    const thr = (rev ? input.brake : input.throttle) * (this.components.roof>0 && this.components.roof<1 ? 0 : 1);
    this.load = thr;
    const brk = rev ? input.throttle : input.brake;

    // --- alusta ja kuormansiirto -------------------------------------------
    const surf = world ? world.sample(this.x, this.z) : null;
    const baseGrip = surf ? surf.grip : 1;
    const L = spec.wheelbase;
    const staticFront = spec.mass * G * spec.cgToRear / L;
    const staticRear = spec.mass * G * spec.cgToFront / L;
    const df = 0.5 * AIR * (spec.downforce+0.38*this.components.spoiler) * speed * speed;

    const longShift = spec.mass * this.accelLong * spec.cgHeight / L;
    const latShift = spec.mass * this.accelLat * spec.cgHeight / spec.trackWidth;
    const fzF = clamp(staticFront - longShift + df*0.42, 0, staticFront+staticRear+df);
    const fzR = staticFront+staticRear+df-fzF;
    const [fl,fr,rl,rr] = this.wheels;
    const barF = (fl.jounce-fr.jounce)*5200;
    const barR = (rl.jounce-rr.jounce)*3600;
    const frontRoll = clamp(latShift*spec.rollBalance-barF,-fzF/2,fzF/2);
    const rearRoll = clamp(latShift*(1-spec.rollBalance)-barR,-fzR/2,fzR/2);
    fl.load = fzF/2+frontRoll; fr.load = fzF-fl.load;
    rl.load = fzR/2+rearRoll; rr.load = fzR-rl.load;

    const ratio = this.driveRatio;
    this.gearedRpm = Math.abs((rl.omega+rr.omega)*0.5*ratio)*60/(2*Math.PI);
    this.clutch = input.clutch;
    const slip = Math.max(Math.abs(rl.slipRatio),Math.abs(rr.slipRatio));
    let traction=1;
    if (tires.tcs && thr>0.05) traction = clamp(1-Math.max(0,slip-tires.tcs)*9-espOver*6,0.04,1);
    // Launch control hands torque back to the driver on turn-in or a clutch kick.
    if (!tires.tcs && !input.handbrake && this.clutch<0.05 && this.dual) {
      const desire = clamp(Math.abs(input.steer)*4+Math.max(0,Math.abs(this.sideSlip)-0.13)*1.6,0,1);
      const target = 0.095 + desire*0.49;
      traction *= clamp(1-(slip-target)*7,0.015,1);
    }
    if (spec.tcs && !input.handbrake) traction *= clamp(1-(slip-0.22)*2.2,0.15,1);
    if (this.rpm >= spec.redline && this.limiterTimer<=0) {
      this.limiterTimer=0.07;
      if (thr>0.5) this.backfire=1;
    }
    this.limiterTimer=Math.max(0,this.limiterTimer-h);
    const shift=clamp(1-this.shiftTimer/this.shiftTime,0,1);
    const yawTarget=clamp(this.steerAngle*vLon/L,-1.45,1.45);
    transmit(this.power,h,thr,this.clutch,ratio,this.oldRatio,shift,+this.dual,rl.omega,rr.omega,
      spec.wheelInertia,spec.engineInertia,torqueAt(spec.torqueCurve,this.rpm)*spec.powerLimit,
      spec.idle,spec.redline,(spec.engine.layout==='w16'?1.1:0)+0.29*spec.upgrades.turbo,
      spec.lsdLock,(yawTarget-this.yawRate)*(tires.tcs?1:0.16),traction,this.limiterTimer,speed);
    this.rpm=this.power.rpm;
    this.ventPeak=Math.max(this.ventPeak,this.power.vent);
    const driveEach=this.power.drive*0.5, lockTorque=this.power.bias;

    let sumFx = 0, sumFz = 0, sumM = 0;
    const brakeF = spec.brakeTorque * spec.brakeBalance * brk;
    const brakeR = spec.brakeTorque * (1 - spec.brakeBalance) * brk;
    const hbScale = tires.handbrake !== undefined ? tires.handbrake : 1;
    const handbrake = input.handbrake ? (spec.brakeTorque * 0.62 + 700) * hbScale : 0;

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const nominal = (w.front ? staticFront : staticRear)*0.5;
      suspension(w,h,w.load,nominal,+w.front,Math.sign(w.px),this.steerAngle,spec.tune.camber,spec.upgrades.suspension);
      const turn = Math.tan(this.steerAngle);
      w.steer = w.toe + (w.front ? Math.atan2(turn*L,L-turn*w.px) : 0);

      const wheelSurf = world ? world.sample(
        this.x + (w.px * cy + w.pz * sy),
        this.z + (-w.px * sy + w.pz * cy)
      ) : null;
      w.grip = wheelSurf ? wheelSurf.grip : baseGrip;
      w.onRoad = wheelSurf ? wheelSurf.onRoad : true;

      // Renkaan kosketuspisteen nopeus korin koordinaatistossa.
      const wLat = vLat + this.yawRate * w.pz;
      const wLon = vLon - this.yawRate * w.px;

      const cs = Math.cos(w.steer), ss = Math.sin(w.steer);
      const tLon = wLat * ss + wLon * cs;
      const tLat = wLat * cs - wLon * ss;

      const R = spec.wheelRadius;
      const vRef = Math.max(Math.abs(tLon), 3.8, w.load*R*R*18*h/(1.32*spec.wheelInertia));
      const slipLong = (tLon - w.omega * R) / vRef;
      const slipLat = tLat / vRef;
      w.slipRatio = slipLong;
      w.slipAngle = Math.atan2(tLat, Math.max(Math.abs(tLon), 0.6));

      const sxn = slipLong / PEAK_LONG;
      const syn = slipLat / tires.peakLat;
      const sn = Math.hypot(sxn, syn);

      const mu = (w.front ? spec.gripFront * tires.front : spec.gripRear * tires.rear) * w.grip
        * (input.handbrake && !w.front ? (tires.handbrakeMu !== undefined ? tires.handbrakeMu : 0.86) : 1)
        * (1 - this.damage * 0.12);
      // Kuormariippuvainen kitka: rengas menettää suhteellista pitoa kuorman kasvaessa.
      contact(w,h,w.load,nominal,-slipLong,Math.atan(slipLat),tLon,tLat,w.omega*R,
        mu*(w.arm>=.99 ? .015 : 1-w.arm*0.65),this.components.water,+!!tires.tcs,+!!w.onRoad,+this.winter);
      const fLon=w.longitudinal, fLat=w.lateral;
      w.slipSpeed = Math.hypot(tLon - w.omega * R, tLat);
      w.saturation = clamp(sn, 0, 4);

      // Moottorin hitaus on jo huomioitu kytkimen impulssissa.
      const driven = !w.front && this.gear !== 0;
      const Iw = spec.wheelInertia;
      let torque = -fLon * R;
      if (driven) torque += driveEach + (i === WHEEL_RL ? -lockTorque : lockTorque);
      w.omega += torque / Iw * h;

      let brake = w.front ? brakeF : brakeR;
      if (!w.front) brake += handbrake;
      const absOn = tires.absAlways || (spec.abs && !input.handbrake);
      if (absOn && brake > 0 && Math.abs(slipLong) > 0.18) {
        brake *= clamp(1 - (Math.abs(slipLong) - 0.18) * 3, 0.1, 1);
      }
      if (brake > 0) {
        const dw = brake / Iw * h;
        if (Math.abs(w.omega) <= dw) w.omega = 0;
        else w.omega -= Math.sign(w.omega) * dw;
      }

      // Voimat takaisin korin koordinaatistoon.
      const bx = fLon * ss + fLat * cs;
      const bz = fLon * cs - fLat * ss;
      w.fx = bx; w.fy = bz;
      sumFx += bx;
      sumFz += bz;
      sumM += w.pz * bx - w.px * bz + w.mz;
    }

    // --- ilmanvastus, vierintävastus, mäki --------------------------------
    const drag = 0.5 * AIR * (spec.dragArea+0.12*this.components.spoiler) * speed;
    sumFz -= drag * vLon;
    sumFx -= drag * vLat;
    const rollRes = 0.013 * spec.mass * G;
    if (speed > 0.2) {
      sumFz -= rollRes * (vLon / speed);
      sumFx -= rollRes * (vLat / speed);
    }

    if (surf && (surf.slopeX || surf.slopeZ)) {
      const gx = -spec.mass * G * surf.slopeX;
      const gz = -spec.mass * G * surf.slopeZ;
      sumFx += gx * cy - gz * sy;
      sumFz += gx * sy + gz * cy;
    }

    const ax = sumFx / spec.mass;
    const az = sumFz / spec.mass;

    // Kuormansiirto seuraa kiihtyvyyttä viiveellä - jäykempi alusta = nopeampi vaste.
    const k = Math.min(1, spec.loadTransferRate * h);
    this.accelLong += (az - this.accelLong) * k;
    this.accelLat += (ax - this.accelLat) * k;

    this.vx += (ax * cy + az * sy) * h;
    this.vz += (-ax * sy + az * cy) * h;

    // Vakautuksen momentti: pyrkii kaantamaan auton takaisin kulkusuuntaan.
    // Merkki on mitattu, ei paatelty - katso drift-testi scratchpadissa.
    if (this.dual && !input.handbrake && Math.abs(input.steer)<0.02) {
      const centre = 1-clamp((Math.abs(this.sideSlip)-0.08)*11,0,1);
      sumM += (this.sideSlip*42-this.yawRate*10.4)*spec.inertia*centre;
    }
    if (espOver > 0) {
      sumM += this.espSign * espOver * tires.espYaw * spec.mass * Math.max(6, speed);
      sumM -= this.yawRate * tires.espDamp * spec.inertia;
    }

    this.yawRate += sumM / spec.inertia * h;
    // Pieni vaimennus estää loputtoman pyörimisen paikallaan.
    this.yawRate *= 1 - Math.min(0.5, (speed < 1.5 ? 3.5 : 0.25) * h);
    this.yaw += this.yawRate * h;

    this.x += this.vx * h;
    this.z += this.vz * h;

    if (this.speed < 0.12 && thr < 0.05) {
      this.vx *= 0.7; this.vz *= 0.7;
    }

    this.shiftTimer = Math.max(0, this.shiftTimer - h);
    this.backfire = Math.max(0, this.backfire - h * 6);
    this.lastImpact = Math.max(0, this.lastImpact - h);
    this.damage = Math.max(0, this.damage - h * 0.02);
  }

  // Automaatti päättää välityksen todellisen pyörännopeuden mukaan, ei kytkimen
  // luistaessa nousevan kierroslukumittarin mukaan.
  autoShift(input) {
    const spec = this.spec;
    if (this.shiftTimer > 0) return;
    const fwd = this.vLon || 0;
    if (this.gear < 0) {
      // Peruutuksesta ykköselle vasta kun taaksepäin liike on loppunut.
      if (input.throttle > 0.1 && fwd > -0.9) this.gear = 1;
      return;
    }
    if (this.gear === 0) { if (input.throttle > 0.1) this.gear = 1; return; }
    const rpm = Math.max(Math.min(this.gearedRpm || 0, Math.abs(fwd)/spec.wheelRadius*this.driveRatio*11.4), spec.idle);
    const up = spec.redline * 0.93;
    const down = spec.redline * 0.42;
    if (rpm > up && this.gear < spec.gears.length) this.shiftUp();
    else if (rpm < down && this.gear > 1) this.shiftDown();
    else if (this.gear === 1 && input.brake > 0.5 && input.throttle < 0.05 && !input.handbrake && fwd < 0.9) this.gear = -1;
  }

  updateVisuals(dt) {
    const spec = this.spec;
    for (const w of this.wheels) {
      w.spin += w.omega * dt;
      const target = clamp(0.5+w.jounce*4.5,0.02,0.98);
      w.compression += (target - w.compression) * Math.min(1, 8 * dt);
    }
    const targetPitch = clamp(-this.accelLong * 0.011, -0.09, 0.09);
    const targetRoll = clamp(this.accelLat * 0.014, -0.12, 0.12);
    this.pitch += (targetPitch - this.pitch) * Math.min(1, 7 * dt);
    this.roll += (targetRoll - this.roll) * Math.min(1, 7 * dt);
  }

  // Törmäys seinään: nopeus heijastetaan normaalin suuntaan ja auto menettää vauhtia.
  applyImpact(nx, nz, penetration, restitution = 0.28) {
    this.x += nx * penetration;
    this.z += nz * penetration;
    const vn = this.vx * nx + this.vz * nz;
    if (vn < 0) {
      this.vx -= (1 + restitution) * vn * nx;
      this.vz -= (1 + restitution) * vn * nz;
      const impact = Math.abs(vn);
      if (impact>2.2) {
        const c=Math.cos(this.yaw), sn=Math.sin(this.yaw);
        const x=-nx*c+nz*sn, z=-nx*sn-nz*c;
        const w=this.wheels[(z<0?2:0)+(x>0?1:0)];
        collideBody(this.components,this.power,w,impact,this.spec.mass,restitution,x,z);
        this.crashId++;
      }
      this.vx *= 0.86; this.vz *= 0.86;
      this.yawRate *= 0.55;
      this.damage = Math.min(1, this.damage + impact * 0.012);
      this.lastImpact = Math.max(this.lastImpact, Math.min(1, impact / 12));
      return impact;
    }
    return 0;
  }
}
