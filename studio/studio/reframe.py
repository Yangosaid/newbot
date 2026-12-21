"""Smart vertical reframing: a virtual camera that follows the main face (YuNet detections), falls back to
the moving subject (motion-saliency centroid), and moves smoothly — dead-zone + speed-limited easing,
snapping only at scene cuts so the camera never whips across mid-shot."""
import numpy as np


class Camera:
    def __init__(self, analysis, out_aspect=9 / 16, fps=30.0):
        vi = analysis["visual"]
        self.W, self.H = vi["w"], vi["h"]
        ax, ay, aw, ah = analysis["media"].get("active") or [0, 0, self.W, self.H]
        self.ax, self.ay, self.aw, self.ah = ax, ay, aw, ah        # picture area without black borders
        bb = np.array(vi.get("bbox") or [[0, 0, 1, 1]], dtype=float)
        # per-sample picture area; tighten by 2 px and smooth over 1 s so a single dark frame can't jerk the frame
        k = 5
        pad = np.pad(bb, ((k, k), (0, 0)), mode="edge")
        self.bb = np.stack([np.median(pad[i:i + 2 * k + 1], 0) for i in range(len(bb))])
        self.step = vi["step"]
        self.fps = fps
        self.aspect = out_aspect
        dur = analysis["media"]["duration"]
        cuts = sorted({round(s[0], 2) for s in analysis.get("scenes", []) if s[0] > 0})
        tgt, tgt_y, kind, fh = [], [], [], []
        last = .5
        subj, pend, snaps = None, 0, set()

        def score(f, tm):
            return f[2] * f[3] * (0.6 + f[4]) * (0.35 + (f[5] / tm if len(f) > 5 else .5))

        for i, faces in enumerate(vi["faces"]):
            if faces:
                tm = max((g[5] for g in faces if len(g) > 5), default=0) or 1e-6
                best = max(faces, key=lambda f: score(f, tm))      # talking + biggest + most confident
                chosen = best
                if subj is not None:
                    near = min(faces, key=lambda f: abs(f[0] - subj))
                    if abs(near[0] - subj) < .12:                   # our subject is still in shot
                        if best is not near and score(best, tm) > 1.5 * score(near, tm):
                            pend += 1                               # someone else is clearly talking…
                        else:
                            pend = 0
                        chosen = best if pend >= 4 else near        # …for 1 s before we switch
                        if pend >= 4:
                            pend = 0
                big = [g for g in faces if g[2] * g[3] > .5 * chosen[2] * chosen[3]]
                if len(big) >= 2:                                   # two people who fit together: frame both
                    xs = [g[0] for g in big]
                    if max(xs) - min(xs) < self.crop_w_norm() * .8:
                        chosen = [float(np.mean(xs)), float(np.mean([g[1] for g in big])), chosen[2], chosen[3], chosen[4]]
                if subj is not None and abs(chosen[0] - subj) > .2:
                    snaps.add(i)                                    # far switch = cut, never a pan across the frame
                subj = chosen[0]
                tgt.append(chosen[0]); tgt_y.append(chosen[1]); kind.append("face"); last = chosen[0]; fh.append(chosen[3])
            else:
                pend = 0
                sal = vi["sal"][i] if i < len(vi["sal"]) else None
                if sal is not None:
                    v = .7 * last + .3 * sal[0]
                    tgt.append(v); tgt_y.append(sal[1]); kind.append("motion"); last = v; fh.append(None)
                else:
                    tgt.append(last); tgt_y.append(.45); kind.append("hold"); fh.append(None)
        self.followed = list(tgt)
        self.kind = kind
        n = int(dur * fps) + 2
        t_fine = np.arange(n) / fps
        raw = np.interp(t_fine, np.arange(len(tgt)) * self.step, tgt) if tgt else np.full(n, .5)
        raw_y = np.interp(t_fine, np.arange(len(tgt_y)) * self.step, tgt_y) if tgt_y else np.full(n, .45)
        cut_frames = {int(c * fps) for c in cuts} | {int(i * self.step * fps) for i in snaps}
        x = np.empty(n)
        cur, vel = raw[0], 0.0
        dead = .045
        for k in range(n):
            if k in cut_frames:
                cur, vel = raw[min(n - 1, k + int(.25 * fps))], 0.0     # new shot: start framed correctly
            err = raw[k] - cur
            if abs(err) > dead:
                vel = .88 * vel + .12 * (err - np.sign(err) * dead) * .18
            else:
                vel *= .85
            vel = float(np.clip(vel, -.012, .012))                        # max pan speed per frame
            cur += vel
            x[k] = cur
        self.x = x
        self.y = np.convolve(raw_y, np.ones(15) / 15, mode="same")
        # adaptive zoom: in wide shots the face is small, so move in until it fills ~28 % of the frame height
        # (max 1.7x to keep resolution), smoothed over ~1.5 s, reset at cuts
        zs = np.array([float(np.clip(.28 / h, 1.0, 1.7)) if h else 1.0 for h in fh]) if fh else np.ones(1)
        zf = np.interp(t_fine, np.arange(len(zs)) * self.step, zs)
        z = np.empty(n); cz = zf[0]
        for k in range(n):
            if k in cut_frames:
                cz = zf[min(n - 1, k + int(.5 * fps))]
            cz += (zf[k] - cz) * .03
            z[k] = cz
        self.zf = z

    def crop_w_norm(self):
        cw = min(self.W, self.H * self.aspect)
        return cw / self.W

    def window(self, t, zoom=1.0):
        """Crop rectangle (x, y, w, h) in source pixels for source time t."""
        k = int(np.clip(round(t * self.fps), 0, len(self.x) - 1))
        auto = self.zf[k] if hasattr(self, "zf") else 1.0
        zoom = zoom * auto
        i = int(np.clip(t / self.step, 0, len(self.bb) - 1))
        b = self.bb[i]
        self.ax, self.ay = b[0] * self.W + 2, b[1] * self.H + 2
        self.aw, self.ah = (b[2] - b[0]) * self.W - 4, (b[3] - b[1]) * self.H - 4
        if self.aw / self.ah > self.aspect:    # wider than target: crop width
            ch = self.ah / zoom
            cw = ch * self.aspect
        else:                                  # taller/narrower than target: crop height
            cw = self.aw / zoom
            ch = cw / self.aspect
        cx = self.x[k] * self.W
        cy = (self.ay + self.ah / 2) if zoom <= 1.001 else (self.y[k] * self.H + .12 * ch)  # eyes in the upper third when zoomed
        x0 = float(np.clip(cx - cw / 2, self.ax, self.ax + self.aw - cw))
        y0 = float(np.clip(cy - ch / 2, self.ay, self.ay + self.ah - ch))
        return x0, y0, cw, ch

    def framing_report(self, ranges):
        """Share of face samples (within the used ranges) whose face centre is inside the crop."""
        vi_faces = 0
        inside = 0
        for s, e in ranges:
            for t in np.arange(s, e, .25):
                i = int(t / self.step)
                if i >= len(self.kind) or self.kind[i] != "face":
                    continue
                vi_faces += 1
                x0, _, cw, _ = self.window(t)
                fx = self.followed[i] * self.W
                if x0 + .08 * cw <= fx <= x0 + .92 * cw:
                    inside += 1
        return {"face_samples": vi_faces, "face_inside_frame": round(inside / vi_faces, 3) if vi_faces else None}

    def _face_x(self, i):
        return self._faces_cache[i] if hasattr(self, "_faces_cache") else .5

    def attach_faces(self, analysis):
        def main_face(f):   # the face the camera is supposed to follow (talking one first)
            tm = max((g[5] for g in f if len(g) > 5), default=0) or 1e-6
            return max(f, key=lambda g: g[2] * g[3] * (0.6 + g[4]) * (0.35 + (g[5] / tm if len(g) > 5 else .5)))[0]
        self._faces_cache = [main_face(f) if f else .5 for f in analysis["visual"]["faces"]]
        return self
