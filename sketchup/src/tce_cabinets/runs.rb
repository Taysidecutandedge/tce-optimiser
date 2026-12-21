# TCE Cabinets — runs: Fill a gap with equal units, and worktops over the base runs.
module TCE
  module Cabinets
    class << self
      # The wall face a unit stands against, and its entry from units_on.
      def face_of(inst)
        wall_faces.each do |f|
          u = units_on(f).find { |x| x[:e] == inst }
          return [f, u] if u
        end
        nil
      end

      # Free space (mm) beside a unit along its wall, to the next unit of the same tier or the wall end.
      # side 'right' = the unit's own right (looking at its front).
      def gap_beside(inst, side)
        f, me = face_of(inst)
        return nil unless f
        sgn = inst.transformation.xaxis.dot(f[:d]) > 0 ? 1 : -1
        dir = side == 'right' ? sgn : -sgn # +1 = towards the wall's end, -1 = towards its start
        others = units_on(f).reject { |x| x[:e] == inst || x[:wall] != me[:wall] }
        if dir > 0
          stop = ([f[:len]] + others.map { |x| x[:a] }.select { |v| v >= me[:b] - 1.mm }).min
          (stop - me[:b]).to_mm
        else
          stop = ([0] + others.map { |x| x[:b] }.select { |v| v <= me[:a] + 1.mm }).max
          (me[:a] - stop).to_mm
        end
      end

      def fill_gap
        inst = selected_cabinet
        unless inst
          UI.messagebox('Click the unit next to the gap first, then Fill puts equal units into the space beside it, up to the next unit or the wall end.')
          return
        end
        unless face_of(inst)
          UI.messagebox('Fill works on units standing against a TCE wall (Draw walls first, then place the unit on it).')
          return
        end
        gr = gap_beside(inst, 'right').to_f.floor
        gl = gap_beside(inst, 'left').to_f.floor
        side = gr >= gl ? 'right' : 'left'
        g = [gr, gl].max
        if g < 100
          UI.messagebox("There's no room beside this unit (right #{gr}mm, left #{gl}mm).")
          return
        end
        res = UI.inputbox(["Side (right #{gr}mm, left #{gl}mm)", 'How many units'], [side, [(g / 600.0).ceil, 1].max.to_s], ['right|left', ''], 'TCE Fill gap')
        return unless res
        side = res[0]
        g = side == 'right' ? gr : gl
        n = res[1].to_i
        return if n < 1 || g < 100
        c = JSON.parse(inst.definition.get_attribute(DICT, 'cab'))
        w = (g.to_f / n * 2).floor / 2.0 # to the half mm, never wider than the gap
        el = extra(c, 'left'); er = extra(c, 'right')
        nc = c.merge('W' => w, 'ep' => 'none', 'fil' => 'none')
        t = inst.transformation
        base = inst.definition.get_attribute(DICT, 'label') || inst.definition.name
        items = (0...n).map do |k|
          off = side == 'right' ? c['W'].to_f + er + k * w : -(el + (k + 1) * w)
          o = along(t.origin, t.xaxis, mm(off))
          { c: nc, name: "#{base.sub(/\s*\d+\z/, '')} #{w.round}".strip,
            o: [o.x, o.y, o.z], x: t.xaxis.to_a, y: t.yaxis.to_a }
        end
        panel_js("TCEUI.fill(#{JSON.generate(items)})")
        items.size
      end

      # Panel sends back each new unit's parts and where it goes.
      def place_many(list)
        model = Sketchup.active_model
        model.start_operation('TCE: fill', true)
        made = list.map do |d|
          defn = model.definitions.add(d['name'].to_s.empty? ? 'TCE cabinet' : d['name'])
          fill_definition(defn, d)
          o = Geom::Point3d.new(*d['o'])
          x = Geom::Vector3d.new(*d['x']); y = Geom::Vector3d.new(*d['y'])
          model.active_entities.add_instance(defn, Geom::Transformation.axes(o, x, y, x.cross(y)))
        end
        model.commit_operation
        model.selection.clear
        made.each { |e| model.selection.add(e) }
        made.size
      end

      def worktop_group
        Sketchup.active_model.entities.grep(Sketchup::Group).find { |g| g.get_attribute(DICT, 'worktops') }
      end

      # Worktops over every run of touching base units on each wall (project thickness and overhang).
      def make_worktops
        model = Sketchup.active_model
        pr = project
        tt = pr['worktopT'].to_f
        over = pr['worktopOver'].to_f
        model.start_operation('TCE: worktops', true)
        old = worktop_group
        if old
          old.locked = false
          old.erase!
        end
        grp = model.entities.add_group
        grp.name = 'TCE worktops'
        grp.set_attribute(DICT, 'worktops', true)
        grp.layer = tag('TCE worktops')
        top = mat('TCE worktop', [92, 88, 82])
        list = []
        wall_faces.each do |f|
          bases = units_on(f).select { |u| u[:c]['type'] == 'base' }.sort_by { |u| u[:a] }
          runs = []
          bases.each do |u|
            if runs.last && u[:a] - runs.last[:b] < 5.mm
              runs.last[:b] = [runs.last[:b], u[:b]].max
              runs.last[:us] << u
            else
              runs << { a: u[:a], b: u[:b], us: [u] }
            end
          end
          runs.each do |r|
            depth = r[:us].map { |u| u[:c]['D'].to_f }.max + 18 + over
            z = r[:us].map { |u| u[:c]['leg'].to_f + u[:c]['H'].to_f }.max
            len = (r[:b] - r[:a]).to_mm
            wbox(grp.entities, f, r[:a].to_mm, -depth, z, len, depth, tt, top)
            list << { length: len.round, depth: depth.round, thickness: tt }
          end
        end
        grp.set_attribute(DICT, 'list', JSON.generate(list))
        grp.locked = true
        model.commit_operation
        list
      end
    end
  end
end
