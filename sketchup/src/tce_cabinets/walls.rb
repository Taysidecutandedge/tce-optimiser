# TCE Cabinets — walls and openings.
# A wall is a locked group carrying 'tce_wall' attributes. Its room face runs from (sx,sy) to (ex,ey)
# (mm, floor level); the wall's thickness goes away from the room (opposite the room normal nx,ny).
# Openings are stored on the wall as JSON and the wall is rebuilt around them.
module TCE
  module Cabinets
    WALL = 'tce_wall'.freeze

    class << self
      # ------------------------------------------------------------ project
      PROJECT_DEFAULTS = {
        'legH' => 150, 'baseH' => 720, 'baseD' => 560, 'wallH' => 720, 'wallD' => 300,
        'tallH' => 1970, 'tallD' => 560, 'wardH' => 2000, 'wardD' => 600, 'ceil' => 2400, 'wallT' => 100,
        'plinthSet' => 50, 'worktopT' => 38, 'worktopOver' => 20, 'cornerGap' => 30,
        'skirtH' => 120, 'skirtT' => 18, 'coveH' => 0
      }.freeze

      def project
        raw = Sketchup.active_model.get_attribute('tce_project', 'json')
        saved = raw ? (JSON.parse(raw) rescue {}) : {}
        PROJECT_DEFAULTS.merge(saved)
      end

      def save_project(h)
        model = Sketchup.active_model
        clean = {}
        PROJECT_DEFAULTS.each_key { |k| clean[k] = h[k].to_f if h.key?(k) && h[k].to_s =~ /\A-?\d+(\.\d+)?\z/ }
        model.start_operation('TCE: project settings', true)
        before = project
        model.set_attribute('tce_project', 'json', JSON.generate(before.merge(clean)))
        # skirting / coving sizes changed: redraw the walls
        walls.each { |g| build_wall(g) } if %w[skirtH skirtT coveH].any? { |k| clean.key?(k) && clean[k] != before[k].to_f }
        model.commit_operation
      end

      # --------------------------------------------------------------- walls
      # Where the mouse is on the floor: what it is over (a wall face, a unit, an edge), else where its
      # ray meets the floor, so empty space in a 3D view still gives a sensible point.
      def floor_point(view, ip, x, y)
        hit = ip.respond_to?(:face) && (ip.face || ip.edge || ip.vertex)
        p = ip.position
        if !hit && view.respond_to?(:pickray)
          ray = view.pickray(x, y)
          q = Geom.intersect_line_plane(ray, [Geom::Point3d.new(0, 0, 0), Geom::Vector3d.new(0, 0, 1)])
          p = q if q
        end
        Geom::Point3d.new(p.x, p.y, 0)
      end

      def wall?(e)
        e.is_a?(Sketchup::Group) && !e.get_attribute(WALL, 'sx').nil?
      end

      def walls
        Sketchup.active_model.entities.grep(Sketchup::Group).select { |g| wall?(g) }
      end

      # Wall data in inches as SketchUp vectors: start, end, unit direction, room normal, length, height, thickness.
      def wall_geom(g)
        a = ->(k) { g.get_attribute(WALL, k).to_f }
        s = Geom::Point3d.new(mm(a.call('sx')), mm(a.call('sy')), 0)
        e = Geom::Point3d.new(mm(a.call('ex')), mm(a.call('ey')), 0)
        d = s.vector_to(e)
        len = d.length
        d.normalize! if len > 0
        n = Geom::Vector3d.new(a.call('nx'), a.call('ny'), 0)
        { s: s, e: e, d: d, n: n, len: len, h: mm(a.call('h')), t: mm(a.call('t')), g: g }
      end

      def openings_of(g)
        JSON.parse(g.get_attribute(WALL, 'openings') || '[]')
      rescue StandardError
        []
      end

      # Make a new wall group (mm in). Returns the group.
      def add_wall(sx, sy, ex, ey, nx, ny, h, t)
        g = Sketchup.active_model.entities.add_group
        g.name = 'TCE wall'
        { 'sx' => sx, 'sy' => sy, 'ex' => ex, 'ey' => ey, 'nx' => nx, 'ny' => ny, 'h' => h, 't' => t,
          'ext0' => 0, 'ext1' => 0, 'openings' => '[]' }.each { |k, v| g.set_attribute(WALL, k, v) }
        build_wall(g)
        g.layer = tag("TCE wall #{wall_letter(g)}") if respond_to?(:wall_letter)
        g
      end

      # Draw a box from origin o along three vectors (inches).
      def obox(ents, o, u, v, w)
        grp = ents.add_group # each block on its own so neighbouring blocks don't merge
        e = grp.entities
        pts = [o, o + u, o + u + v, o + v]
        face = e.add_face(pts)
        face.reverse! if face.normal.dot(w) < 0
        face.pushpull(w.length)
        grp
      end

      # p + v * k (v a unit vector, k a signed length in inches)
      def along(p, v, k)
        Geom::Point3d.new(p.x + v.x * k, p.y + v.y * k, p.z + v.z * k)
      end

      def vec(v, len)
        r = v.clone
        r.length = len if len > 0
        r
      end

      # Rebuild a wall's geometry from its attributes: the solid wall with door/window holes,
      # plus pipe boxes and bulkheads on the room side.
      def build_wall(g)
        locked = g.locked?
        g.locked = false if locked
        g.entities.clear!
        w = wall_geom(g)
        return if w[:len] <= 0
        ext0 = mm(g.get_attribute(WALL, 'ext0').to_f)
        ext1 = mm(g.get_attribute(WALL, 'ext1').to_f)
        out = w[:n].reverse
        up = Geom::Vector3d.new(0, 0, 1)
        ops = openings_of(g)
        holes = ops.select { |o| %w[window door].include?(o['type']) }.map do |o|
          a = mm(o['at'].to_f); b = a + mm(o['w'].to_f)
          z0 = o['type'] == 'door' ? 0 : mm(o['sill'].to_f)
          [a, b, z0, z0 + mm(o['h'].to_f)]
        end
        # cut the wall's length at every hole edge, then draw each slice full height or around the hole
        cuts = ([-ext0, w[:len] + ext1] + holes.flat_map { |hh| [hh[0], hh[1]] }).map { |v| v.clamp(-ext0, w[:len] + ext1) }.uniq.sort
        cuts.each_cons(2) do |u0, u1|
          next if u1 - u0 < 0.01
          mid = (u0 + u1) / 2
          hole = holes.find { |hh| mid > hh[0] && mid < hh[1] }
          spans = hole ? [[0, hole[2]], [hole[3], w[:h]]] : [[0, w[:h]]]
          spans.each do |z0, z1|
            next if z1 - z0 < 0.01
            o = along(along(w[:s], w[:d], u0), up, z0)
            obox(g.entities, o, vec(w[:d], u1 - u0), vec(out, w[:t]), vec(up, z1 - z0))
          end
        end
        # real windows and doors in the holes
        ops.each do |o|
          next unless %w[window door].include?(o['type'])
          a = mm(o['at'].to_f); wd = mm(o['w'].to_f)
          z0 = o['type'] == 'door' ? 0 : mm(o['sill'].to_f)
          hh = mm(o['h'].to_f)
          next if wd <= 0 || hh <= 0
          o['type'] == 'door' ? draw_door(g, w, a, wd, z0, hh, o) : draw_window(g, w, a, wd, z0, hh)
        end
        draw_trims(g, w, ops)
        # boxed-in bits stand on the room side
        ops.each do |o|
          case o['type']
          when 'pipebox'
            a = mm(o['at'].to_f); z0 = 0; z1 = mm((o['h'] || 2400).to_f)
          when 'bulkhead'
            a = mm(o['at'].to_f); z1 = w[:h]; z0 = w[:h] - mm(o['h'].to_f)
          else next
          end
          wd = mm(o['w'].to_f); dp = mm(o['d'].to_f)
          next if wd <= 0 || dp <= 0 || z1 <= z0
          obox(g.entities, along(along(w[:s], w[:d], a), up, z0), vec(w[:d], wd), vec(w[:n], dp), vec(up, z1 - z0))
        end
        mat = wall_material
        g.material = mat if mat
        g.locked = true
      end

      def mat(name, rgb, alpha = nil)
        m = Sketchup.active_model.materials
        m[name] || m.add(name).tap { |x| x.color = Sketchup::Color.new(*rgb); x.alpha = alpha if alpha }
      end

      # One block (u along the wall from the start, y in from the room face, z up), all in mm, with a material.
      def wbox(ents, w, u, y, z, du, dy, dz, m)
        return if du <= 0 || dy <= 0 || dz <= 0
        up = Geom::Vector3d.new(0, 0, 1)
        out = w[:n].reverse
        o = along(along(along(w[:s], w[:d], mm(u)), out, mm(y)), up, mm(z))
        obox(ents, o, vec(w[:d], mm(du)), vec(out, mm(dy)), vec(up, mm(dz))).material = m
      end

      # Skirting along the room face (stopping at doors) and coving along the top (project sizes; 0 = none).
      def draw_trims(g, w, ops)
        pr = project
        sh = pr['skirtH'].to_f; st = pr['skirtT'].to_f; ch = pr['coveH'].to_f
        sh = 0 if g.get_attribute(WALL, 'skirt') == 'off'
        ch = 0 if g.get_attribute(WALL, 'cove') == 'off'
        len = w[:len].to_mm
        white = mat('TCE skirting', [246, 245, 240])
        if sh > 0 && st > 0
          ents = g.entities.add_group.tap { |x| x.name = 'Skirting' }.entities
          doors = ops.select { |o| o['type'] == 'door' }.map { |o| [o['at'].to_f, o['at'].to_f + o['w'].to_f] }
          cuts = ([0.0, len] + doors.flatten).map { |v| v.clamp(0.0, len) }.uniq.sort
          cuts.each_cons(2) do |u0, u1|
            mid = (u0 + u1) / 2
            next if doors.any? { |a, b| mid > a && mid < b } || u1 - u0 < 1
            wbox(ents, w, u0, -st, 0, u1 - u0, st, sh, white)
          end
        end
        return unless ch > 0 && len > 1
        ents = g.entities.add_group.tap { |x| x.name = 'Coving' }.entities
        up = Geom::Vector3d.new(0, 0, 1)
        a = along(w[:s], up, w[:h])                          # ceiling/wall corner on the room face
        ctr = along(along(a, w[:n], mm(ch)), up, -mm(ch))   # centre of the hollow, out in the room
        pts = [a]
        (0..8).each do |i|                                   # quarter-round hollow from the ceiling down to the wall
          ang = Math::PI / 2 * i / 8.0
          pts << along(along(ctr, w[:n], -mm(ch) * Math.sin(ang)), up, mm(ch) * Math.cos(ang))
        end
        f = ents.add_face(*pts)
        f.reverse! if f.normal.dot(w[:d]) < 0
        f.pushpull(w[:len])
        ents.each { |e| e.material = white if e.respond_to?(:material=) }
      end

      # Turn skirting or coving on/off for one wall (k = 'skirt' or 'cove').
      def set_wall_trim(g, k, on)
        Sketchup.active_model.start_operation('TCE: wall trims', true)
        g.locked = false
        g.set_attribute(WALL, k, on ? 'on' : 'off')
        build_wall(g)
        Sketchup.active_model.commit_operation
      end

      # Swap which side of these walls is the room: the line you drew stays the room face, the thickness
      # goes to the other side, and skirting, coving and window boards move to the new room side.
      def flip_walls(list)
        return if list.empty?
        Sketchup.active_model.start_operation('TCE: flip wall side', true)
        list.each do |g|
          g.locked = false
          g.set_attribute(WALL, 'nx', -g.get_attribute(WALL, 'nx').to_f)
          g.set_attribute(WALL, 'ny', -g.get_attribute(WALL, 'ny').to_f)
          build_wall(g)
        end
        Sketchup.active_model.commit_operation
      end

      # Window: 70mm frame set in the middle of the wall, glass, and a window board on the room side.
      def draw_window(g, w, a, wd, z0, hh)
        ents = g.entities.add_group.tap { |x| x.name = 'Window' }.entities
        a = a.to_mm; wd = wd.to_mm; z0 = z0.to_mm; hh = hh.to_mm; t = w[:t].to_mm
        f = 60.0; fd = 70.0; fy = [(t - fd) / 2, 0].max
        white = mat('TCE window frame', [245, 245, 242]); glass = mat('TCE glass', [170, 205, 225], 0.35)
        wbox(ents, w, a, fy, z0, f, fd, hh, white)
        wbox(ents, w, a + wd - f, fy, z0, f, fd, hh, white)
        wbox(ents, w, a + f, fy, z0, wd - 2 * f, fd, f, white)
        wbox(ents, w, a + f, fy, z0 + hh - f, wd - 2 * f, fd, f, white)
        wbox(ents, w, a + wd / 2 - f / 2, fy, z0 + f, f, fd, hh - 2 * f, white) if wd > 900 # mullion
        wbox(ents, w, a + f, fy + fd / 2 - 3, z0 + f, wd - 2 * f, 6, hh - 2 * f, glass)
        wbox(ents, w, a - 30, -25, z0 - 25, wd + 60, fy + 25, 25, white) # window board
      end

      # Door: lining round the hole, the door leaf (closed) and architraves on the room side.
      def draw_door(g, w, a, wd, _z0, hh, o)
        ents = g.entities.add_group.tap { |x| x.name = 'Door' }.entities
        a = a.to_mm; wd = wd.to_mm; hh = hh.to_mm; t = w[:t].to_mm
        lin = 18.0; arc = 70.0; leaf = 40.0
        white = mat('TCE door lining', [245, 245, 242]); oak = mat('TCE door', [196, 160, 112])
        wbox(ents, w, a, 0, 0, lin, t, hh, white)
        wbox(ents, w, a + wd - lin, 0, 0, lin, t, hh, white)
        wbox(ents, w, a + lin, 0, hh - lin, wd - 2 * lin, t, lin, white)
        wbox(ents, w, a + lin + 2, 0, 8, wd - 2 * lin - 4, leaf, hh - lin - 10, oak) unless o['leaf'] == 'none'
        wbox(ents, w, a - arc + lin, -15, 0, arc, 15, hh + arc - lin, white)
        wbox(ents, w, a + wd - lin, -15, 0, arc, 15, hh + arc - lin, white)
        wbox(ents, w, a + lin, -15, hh - lin, wd - 2 * lin, 15, arc, white)
      end

      # Floor inside a closed room (room faces of the walls), locked, on its own tag.
      def add_floor(pts)
        return if pts.size < 3
        model = Sketchup.active_model
        g = model.entities.add_group
        g.name = 'TCE floor'
        g.set_attribute(WALL, 'floor', true)
        f = g.entities.add_face(pts)
        f.reverse! if f.respond_to?(:normal) && f.normal.z < 0
        g.material = mat('TCE floor', [205, 200, 190])
        g.layer = tag('TCE floor')
        g.locked = true
        g
      end

      def wall_material
        m = Sketchup.active_model.materials
        m['TCE wall'] || m.add('TCE wall').tap { |x| x.color = Sketchup::Color.new(232, 229, 222) }
      end

      def add_opening(g, o)
        ops = openings_of(g)
        ops << o
        Sketchup.active_model.start_operation('TCE: add opening', true)
        g.locked = false
        g.set_attribute(WALL, 'openings', JSON.generate(ops))
        build_wall(g)
        Sketchup.active_model.commit_operation
      end

      def remove_opening(g, idx)
        ops = openings_of(g)
        return unless idx >= 0 && idx < ops.size
        ops.delete_at(idx)
        Sketchup.active_model.start_operation('TCE: remove opening', true)
        g.locked = false
        g.set_attribute(WALL, 'openings', JSON.generate(ops))
        build_wall(g)
        Sketchup.active_model.commit_operation
      end

      # Open run of walls (not closed): the room is on the inside of the bend, so set each wall's room side
      # from the run's turn direction. A straight single run keeps what was drawn.
      def orient_walls(ws)
        at = ->(g, k) { g.get_attribute(WALL, k).to_f }
        pts = ws.map { |g| [at.call(g, 'sx'), at.call(g, 'sy')] } + [[at.call(ws.last, 'ex'), at.call(ws.last, 'ey')]]
        area = pts.each_with_index.sum { |(x0, y0), i| x1, y1 = pts[(i + 1) % pts.size]; x0 * y1 - x1 * y0 } / 2.0
        return if area.abs < 1.0
        Sketchup.active_model.start_operation('TCE: room side', true, false, true)
        ws.each do |g|
          dx = at.call(g, 'ex') - at.call(g, 'sx'); dy = at.call(g, 'ey') - at.call(g, 'sy')
          len = Math.hypot(dx, dy)
          next if len <= 0
          nx, ny = area >= 0 ? [-dy / len, dx / len] : [dy / len, -dx / len]
          next if nx.round == at.call(g, 'nx').round && ny.round == at.call(g, 'ny').round
          g.locked = false
          g.set_attribute(WALL, 'nx', nx.round)
          g.set_attribute(WALL, 'ny', ny.round)
          g.set_attribute(WALL, 'ext0', 0)
          g.set_attribute(WALL, 'ext1', 0)
          build_wall(g)
        end
        Sketchup.active_model.commit_operation
      end

      def wall_info(g)
        w = wall_geom(g)
        { len: (w[:len].to_mm).round, h: (w[:h].to_mm).round, t: (w[:t].to_mm).round,
          openings: openings_of(g), pid: g.persistent_id,
          skirt: g.get_attribute(WALL, 'skirt') != 'off', cove: g.get_attribute(WALL, 'cove') != 'off' }
      end
    end

    # ---------------------------------------------------------------- walls tool
    # Like Cabinet Sense: click a start corner, the wall locks to the red/green axes, type a length and
    # press Enter (or click), then carry on with the next wall. Double-click, Enter on nothing or Esc to stop.
    # The line you draw is the room face; the 100mm goes to the outside. Ctrl swaps which side that is.
    class WallTool
      def initialize
        @ip = Sketchup::InputPoint.new
        @start = nil
        @end = nil
        @dir = nil
        @room_left = true
        @made = []
        @first = nil
      end

      def activate
        status
        Sketchup.vcb_label = 'Length'
      end

      def deactivate(view)
        view.invalidate
      end

      def resume(view)
        status
        view.invalidate
      end

      def status
        Sketchup.status_text = @start ? 'Type a length and press Enter, or click. Ctrl = wall thickness to the other side. Double-click or Esc to finish.' : 'Click the first corner of the room (room face of the wall).'
      end

      def onMouseMove(_flags, x, y, view)
        @ip.pick(view, x, y)
        p = TCE::Cabinets.floor_point(view, @ip, x, y)
        if @start
          v = @start.vector_to(p)
          if v.x.abs >= v.y.abs # lock to the red or green axis
            @dir = Geom::Vector3d.new(v.x >= 0 ? 1 : -1, 0, 0); len = v.x.abs
          else
            @dir = Geom::Vector3d.new(0, v.y >= 0 ? 1 : -1, 0); len = v.y.abs
          end
          @end = @start.offset(@dir, len)
          # back at the first corner (within 100mm along the locked axis): click there to close the room
          if @first && @made.size >= 2
            u = @start.vector_to(@first)
            if u.parallel?(@dir) && u.dot(@dir) > 0 && (u.length - len).abs < 100.mm
              @end = @first.clone
              view.tooltip = 'First corner: click to close the room'
            end
          end
          Sketchup.vcb_value = @start.distance(@end).to_l.to_s
        else
          @end = p
        end
        view.tooltip = @ip.tooltip
        view.invalidate
      end

      def onLButtonDown(_flags, x, y, view)
        onMouseMove(0, x, y, view) unless @end
        if @start.nil?
          @start = Geom::Point3d.new(@end.x, @end.y, 0)
          @first = @start.clone
        elsif @end && @start.distance(@end) > 1.mm
          make_wall(@start.distance(@end), view)
        end
        status
      end

      def onLButtonDoubleClick(_flags, _x, _y, view)
        finish(view)
      end

      def onUserText(text, view)
        return unless @start && @dir
        len = begin
          text.to_l
        rescue ArgumentError
          UI.messagebox('Type a length, for example 3000')
          return
        end
        make_wall(len, view) if len > 0
      end

      def onKeyDown(key, _repeat, _flags, view)
        if key == COPY_MODIFIER_KEY || (defined?(VK_CONTROL) && key == VK_CONTROL)
          @room_left = !@room_left
          view.invalidate
        elsif key == 13 && @made.empty? && @start.nil?
          finish(view)
        end
        false
      end

      def onCancel(_reason, view)
        finish(view)
      end

      def finish(view)
        # Stopped without closing the room: still put the thickness, skirting and coving on the outside/inside
        # the right way round, whichever way the walls were drawn (Rob, 21 Dec: coving came out on the outside).
        if @made.size >= 2 && !@closed
          TCE::Cabinets.orient_walls(@made)
          @made = []
        end
        Sketchup.active_model.select_tool(nil)
        view.invalidate
      end

      # A closed room: make sure the thickness goes outside whichever way round it was drawn, then
      # square off every outside corner.
      def close_room(ws, t)
        model = Sketchup.active_model
        at = ->(g, k) { g.get_attribute(TCE::Cabinets::WALL, k).to_f }
        area = ws.sum { |g| at.call(g, 'sx') * at.call(g, 'ey') - at.call(g, 'ex') * at.call(g, 'sy') } / 2.0
        model.start_operation('TCE: close room', true, false, true)
        ws.each_with_index do |g, i|
          dx = at.call(g, 'ex') - at.call(g, 'sx'); dy = at.call(g, 'ey') - at.call(g, 'sy')
          len = Math.hypot(dx, dy)
          next if len <= 0
          nx, ny = area >= 0 ? [-dy / len, dx / len] : [dy / len, -dx / len] # room = inside the loop
          nxt = ws[(i + 1) % ws.size]
          ndx = at.call(nxt, 'ex') - at.call(nxt, 'sx'); ndy = at.call(nxt, 'ey') - at.call(nxt, 'sy')
          nl = Math.hypot(ndx, ndy)
          ext = nl > 0 && (ndx * nx + ndy * ny) / nl > 0.5 ? t : 0
          g.locked = false
          g.set_attribute(TCE::Cabinets::WALL, 'nx', nx.round)
          g.set_attribute(TCE::Cabinets::WALL, 'ny', ny.round)
          g.set_attribute(TCE::Cabinets::WALL, 'ext1', ext)
          TCE::Cabinets.build_wall(g)
        end
        TCE::Cabinets.add_floor(ws.map { |g| Geom::Point3d.new(at.call(g, 'sx').mm, at.call(g, 'sy').mm, 0) })
        model.commit_operation
      end

      def room_normal(dir)
        @room_left ? Geom::Vector3d.new(-dir.y, dir.x, 0) : Geom::Vector3d.new(dir.y, -dir.x, 0)
      end

      def make_wall(len, view)
        model = Sketchup.active_model
        pr = TCE::Cabinets.project
        e = @start.offset(@dir, len)
        # within 100mm of the first corner on a room of 3+ walls: close it exactly (typed lengths that are a bit out)
        if @first && @made.size >= 2 && e.distance(@first) < 100.mm && @start.vector_to(@first).parallel?(@dir)
          e = @first.clone
          len = @start.distance(e)
        end
        n = room_normal(@dir)
        model.start_operation('TCE: wall', true)
        g = TCE::Cabinets.add_wall(@start.x.to_mm, @start.y.to_mm, e.x.to_mm, e.y.to_mm, n.x.round, n.y.round, pr['ceil'], pr['wallT'])
        prev = @made.last
        if prev # outside corner square: the earlier wall runs on past the corner when the room turns into its room side
          pn = Geom::Vector3d.new(prev.get_attribute(TCE::Cabinets::WALL, 'nx').to_f, prev.get_attribute(TCE::Cabinets::WALL, 'ny').to_f, 0)
          if @dir.dot(pn) > 0.5
            prev.locked = false
            prev.set_attribute(TCE::Cabinets::WALL, 'ext1', pr['wallT'])
            TCE::Cabinets.build_wall(prev)
          end
        end
        model.commit_operation
        @made << g
        if @first && e.distance(@first) < 1.mm && @made.size > 2 # room closed
          close_room(@made, pr['wallT'])
          @closed = true
          finish(view)
          return
        end
        @start = e
        @end = e
        view.invalidate
      end

      # Full-height see-through wall following the mouse, like Cabinet Sense.
      def draw(view)
        @ip.draw(view) if @ip.display?
        return unless @start && @end
        view.line_width = 3
        view.drawing_color = Sketchup::Color.new(212, 130, 10)
        view.draw(GL_LINES, [@start, @end])
        return unless @dir && @start.distance(@end) > 1.mm
        pr = TCE::Cabinets.project
        t = pr['wallT'].to_f.mm
        h = pr['ceil'].to_f.mm
        out = room_normal(@dir).reverse
        up = Geom::Vector3d.new(0, 0, h)
        a = @start; b = @end; c = @end.offset(out, t); d = @start.offset(out, t)
        top = [a, b, c, d].map { |q| q + up }
        view.drawing_color = Sketchup::Color.new(150, 150, 150, 110)
        view.draw(GL_QUADS, [a, b, top[1], top[0], d, c, top[2], top[3], a, d, top[3], top[0], b, c, top[2], top[1], *top])
        view.line_width = 1
        view.drawing_color = Sketchup::Color.new(46, 125, 79)
        view.draw(GL_LINE_LOOP, [a, b, c, d])
        view.draw(GL_LINE_LOOP, top)
        [a, b, c, d].each_with_index { |q, i| view.draw(GL_LINES, [q, top[i]]) }
      end

      def getExtents
        bb = Geom::BoundingBox.new
        bb.add(@start) if @start
        bb.add(@end) if @end
        bb
      end
    end
  end
end
