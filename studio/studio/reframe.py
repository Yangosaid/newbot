"""Smart vertical reframing: a virtual camera that follows the main face (YuNet detections), falls back to
the moving subject (motion-saliency centroid), and moves smoothly — dead-zone + speed-limited easing,
snapping only at scene cuts so the camera never whips across mid-shot."""
import numpy as np


class Camera:
    def __init__(self, analysis, out_aspect=9 / 16, fps=30.0):
        vi = analysis["visual"]
        self.W, self.H = vi["w"], vi["h"]
        self.step = vi["step"]
        self.fps = fps
        self.aspect = out_aspect
        dur = analysis["media"]["duration"]
        cuts = sorted({round(s[0], 2) for s in analysis.get("scenes", []) if s[0] > 0})
        tgt, tgt_y, kind = [], [], []
        last = .5
        for i, faces in enumerate(vi["faces"]):
            if faces:
                f = max(faces, key=lambda f: f[2] * f[3] * (0.6 + f[4]))   # biggest, most confident face
                big = [g for g in faces if g[2] * g[3] > .5 * f[2] * f[3]]
                if len(big) >= 2:                                          # two people: frame between them if they fit
                    xs = [g[0] for g in big]
                    if max(xs) - min(xs) < self.crop_w_norm() * .8:
                        f = [float(np.mean(xs)), float(np.mean([g[1] for g in big])), f[2], f[3], f[4]]
                tgt.append(f[0]); tgt_y.append(f[1]); kind.append("face"); last = f[0]
            else:
                sal = vi["sal"][i] if i < len(vi["sal"]) else None
                if sal is not None:
                    v = .7 * last + .3 * sal[0]
                    tgt.append(v); tgt_y.append(sal[1]); kind.append("motion"); last = v
                else:
                    tgt.append(last); tgt_y.append(.45); kind.append("hold")
        self.kind = kind
        n = int(dur * fps) + 2
        t_fine = np.arange(n) / fps
        raw = np.interp(t_fine, np.arange(len(tgt)) * self.step, tgt) if tgt else np.full(n, .5)
        raw_y = np.interp(t_fine, np.arange(len(tgt_y)) * self.step, tgt_y) if tgt_y else np.full(n, .45)
        cut_frames = {int(c * fps) for c in cuts}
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

    def crop_w_norm(self):
        cw = min(self.W, self.H * self.aspect)
        return cw / self.W

    def window(self, t, zoom=1.0):
        """Crop rectangle (x, y, w, h) in source pixels for source time t."""
        k = int(np.clip(round(t * self.fps), 0, len(self.x) - 1))
        if self.W / self.H > self.aspect:      # wider than target: crop width
            ch = self.H / zoom
            cw = ch * self.aspect
        else:                                  # taller/narrower than target: crop height
            cw = self.W / zoom
            ch = cw / self.aspect
        cx = self.x[k] * self.W
        cy = (self.H / 2) if zoom <= 1.001 else (self.y[k] * self.H + .1 * ch)  # keep eyes in the upper third when zoomed
        x0 = float(np.clip(cx - cw / 2, 0, self.W - cw))
        y0 = float(np.clip(cy - ch / 2, 0, self.H - ch))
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
                fx = self._face_x(i) * self.W
                if x0 + .08 * cw <= fx <= x0 + .92 * cw:
                    inside += 1
        return {"face_samples": vi_faces, "face_inside_frame": round(inside / vi_faces, 3) if vi_faces else None}

    def _face_x(self, i):
        return self._faces_cache[i] if hasattr(self, "_faces_cache") else .5

    def attach_faces(self, analysis):
        self._faces_cache = [max(f, key=lambda g: g[2] * g[3])[0] if f else .5 for f in analysis["visual"]["faces"]]
        return self
