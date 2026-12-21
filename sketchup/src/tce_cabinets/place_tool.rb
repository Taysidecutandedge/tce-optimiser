# TCE Cabinets — placing / moving tool (Cabinet Sense style).
# Near a TCE wall the unit turns so its carcass back sits on the wall's room face; heights are already in
# the unit (base/tall on the floor, wall units with their tops in line with the talls). Along the wall it
# clicks tight to other units (allowing for end panels and fillers), into the wall ends, and past a
# perpendicular run in a corner with the corner gap. Type a number to set the gap from what it snapped to.
module TCE
  module Cabinets
    class PlaceTool
      SNAP = 100.mm     # how close before it clicks to something
      WALL_REACH = 900.mm

      # defn: the cabinet definition to place. inst: an existing instance to move (nil = new one).
      def initialize(defn, inst = nil)
        @defn = defn
        @inst = inst
        @ip = Sketchup::InputPoint.new
        c = JSON.parse(defn.get_attribute(DICT, 'cab'))
        @c = c
        @w = mm(c['W']); @d = mm(c['D'])
        @el = mm(TCE::Cabinets.extra(c, 'left')); @er = mm(TCE::Cabinets.extra(c, 'right'))
        @tr = inst ? inst.transformation : Geom::Transformation.new
        @axes = [Geom::Vector3d.new(1, 0, 0), Geom::Vector3d.new(0, 1, 0)]
        @snap = nil
        @lastref = nil
      end

      def mm(v)
        v.to_f.mm
      end

      def activate
        Sketchup.status_text = 'Move near a wall: the unit turns onto it and clicks to units and corners. Click to place. Type a gap in the box to set the distance from what it snapped to. Esc to cancel.'
        Sketchup.vcb_label = 'Gap'
        @inst.hidden = true if @inst
      end

      def deactivate(view)
        @inst.hidden = false if @inst && @inst.valid?
        # a new unit that never got dropped (Esc or another tool) leaves nothing behind
        TCE::Cabinets.tidy_unused(@defn) if @inst.nil? && !@placed && @defn.valid?
        view.invalidate
      end

      def onCancel(_r, view)
        cancel(view)
      end

      def cancel(view)
        Sketchup.active_model.select_tool(nil)
        view.invalidate
      end

      # ---------------------------------------------------------------- snapping
      def others
        Sketchup.active_model.active_entities.grep(Sketchup::ComponentInstance).select do |e|
          e != @inst && TCE::Cabinets.cabinet?(e)
        end
      end

      def info(e)
        c = JSON.parse(e.definition.get_attribute(DICT, 'cab'))
        t = e.transformation
        { o: t.origin, x: t.xaxis, y: t.yaxis, w: mm(c['W']), d: mm(c['D']),
          el: mm(TCE::Cabinets.extra(c, 'left')), er: mm(TCE::Cabinets.extra(c, 'right')), type: c['type'] }
      end

      # The wall face the mouse is in front of. Either face of a wall works: if the mouse is on the far
      # side (walls drawn the other way round, or a unit on the outside of a wall) the unit goes on that face.
      def nearest_wall(p)
        best = nil
        TCE::Cabinets.walls.each do |g|
          w = TCE::Cabinets.wall_geom(g)
          next if w[:len] <= 0
          v = w[:s].vector_to(p)
          u = v.dot(w[:d])
          next if u < -WALL_REACH / 2 || u > w[:len] + WALL_REACH / 2
          dist = v.dot(w[:n]) # in front of the face drawn
          if dist > -w[:t] / 2
            face = w
          else # behind it: use the other face
            dist = -(dist + w[:t])
            o = TCE::Cabinets.along(w[:s], w[:n].reverse, w[:t])
            face = w.merge(s: o, n: w[:n].reverse)
          end
          next if dist < -w[:t] || dist > WALL_REACH
          best = [dist.abs, face] if best.nil? || dist.abs < best[0]
        end
        best && best[1]
      end

      def onMouseMove(_f, x, y, view)
        @ip.pick(view, x, y)
        p = TCE::Cabinets.floor_point(view, @ip, x, y)
        @wall = nearest_wall(p)
        @snap = nil
        if @wall
          n = @wall[:n]
          yv = n.reverse
          xv = yv.cross(Geom::Vector3d.new(0, 0, 1))
          # unit's left/right along its own X, measured from the wall start
          a = (@wall[:s].vector_to(p)).dot(xv) - @w / 2
          a = snap_along(a, xv, yv)
          foot = TCE::Cabinets.along(@wall[:s], xv, a)
          origin = TCE::Cabinets.along(foot, n, @d)
          @axes = [xv, yv]
        else
          xv, yv = @axes
          origin = TCE::Cabinets.along(TCE::Cabinets.along(p, xv, -@w / 2), yv, -@d / 2)
          origin = snap_free(origin, xv, yv)
        end
        @tr = Geom::Transformation.axes(origin, xv, yv, Geom::Vector3d.new(0, 0, 1))
        Sketchup.vcb_value = ''
        view.tooltip = @snap ? "Snapped: #{@snap[:what]}" : (@wall ? 'On wall' : '')
        view.invalidate
      end

      # Along a wall: positions are numbers measured along xv from the wall start.
      def snap_along(a, xv, yv)
        ref = @wall[:s]
        cands = [] # [position of our left carcass edge, what]
        lo = [0, (@wall[:len] * @wall[:d].dot(xv))].min
        hi = [0, (@wall[:len] * @wall[:d].dot(xv))].max
        cands << [lo + @el, 'wall end', :left, lo]
        cands << [hi - @w - @er, 'wall end', :right, hi]
        gap = mm(TCE::Cabinets.project['cornerGap'])
        others.each do |e|
          o = info(e)
          if o[:y].parallel?(yv) && o[:y].dot(yv) > 0
            # same wall line? its back must be on this wall too
            back = TCE::Cabinets.along(o[:o], o[:y], o[:d])
            next unless (ref.vector_to(back)).dot(@wall[:n]).abs < 30.mm
            b = (ref.vector_to(o[:o])).dot(xv)
            cands << [b + o[:w] + o[:er] + @el, e.definition.name, :left, b + o[:w] + o[:er]]
            cands << [b - o[:el] - @er - @w, e.definition.name, :right, b - o[:el]]
          elsif o[:y].parallel?(xv) && (o[:type] == 'wall') == (@c['type'] == 'wall')
            # a unit on the wall round the corner: stop short of its fronts by the corner gap
            front = TCE::Cabinets.along(o[:o], o[:y], -18.mm)
            f = (ref.vector_to(front)).dot(xv)
            if (f - lo).abs < (f - hi).abs
              cands << [f + gap + @el, "corner gap #{TCE::Cabinets.project['cornerGap'].round} past #{e.definition.name}", :left, f + gap]
            else
              cands << [f - gap - @er - @w, "corner gap #{TCE::Cabinets.project['cornerGap'].round} before #{e.definition.name}", :right, f - gap]
            end
          end
        end
        best = cands.min_by { |c| (c[0] - a).abs }
        if best && (best[0] - a).abs < SNAP
          @snap = { what: best[1], side: best[2], edge: best[3], xv: xv }
          return best[0]
        end
        a
      end

      # Away from walls: click tight to a parallel unit beside it.
      def snap_free(origin, xv, yv)
        others.each do |e|
          o = info(e)
          next unless o[:y].parallel?(yv) && o[:y].dot(yv) > 0
          dv = o[:o].vector_to(origin)
          next if dv.dot(yv).abs > SNAP || dv.z.abs > 1.mm
          a = dv.dot(xv)
          [[o[:w] + o[:er] + @el, :left], [-(o[:el] + @er + @w), :right]].each do |t, side|
            next unless (a - t).abs < SNAP
            @snap = { what: e.definition.name, side: side, xv: xv }
            return TCE::Cabinets.along(o[:o], xv, t)
          end
        end
        origin
      end

      # Typed gap: move away from whatever it snapped to by that much.
      def onUserText(text, view)
        return unless @snap
        gap = begin
          text.to_l
        rescue ArgumentError
          return
        end
        dir = @snap[:side] == :left ? @snap[:xv] : @snap[:xv].reverse
        @tr = Geom::Transformation.translation(vec(dir, gap)) * @tr
        place(view)
      end

      def vec(v, len)
        r = v.clone
        r.length = len if len.to_f > 0
        r
      end

      def onLButtonDown(_f, _x, _y, view)
        place(view)
      end

      def place(view)
        model = Sketchup.active_model
        model.start_operation(@inst ? 'TCE: move unit' : 'TCE: place unit', true)
        if @inst
          @inst.hidden = false
          @inst.transformation = @tr
          placed = @inst
        else
          placed = model.active_entities.add_instance(@defn, @tr)
          @placed = true
        end
        model.commit_operation
        model.selection.clear
        model.selection.add(placed)
        @inst = placed if @inst
        model.select_tool(nil)
        view.invalidate
      end

      # ---------------------------------------------------------------- preview
      def draw(view)
        @ip.draw(view) if @ip.display?
        bb = @defn.bounds
        pts = [bb.corner(0), bb.corner(1), bb.corner(3), bb.corner(2), bb.corner(4), bb.corner(5), bb.corner(7), bb.corner(6)].map { |q| q.transform(@tr) }
        view.line_width = 2
        view.drawing_color = @snap ? Sketchup::Color.new(46, 125, 79) : Sketchup::Color.new(212, 130, 10)
        view.draw(GL_LINE_LOOP, pts[0..3])
        view.draw(GL_LINE_LOOP, pts[4..7])
        4.times { |i| view.draw(GL_LINES, [pts[i], pts[i + 4]]) }
        return unless @snap
        view.draw_points([@tr.origin], 10, 2, Sketchup::Color.new(46, 125, 79))
      end

      def getExtents
        bb = Geom::BoundingBox.new
        @defn.bounds.tap { |b| 8.times { |i| bb.add(b.corner(i).transform(@tr)) } }
        bb
      end
    end
  end
end
