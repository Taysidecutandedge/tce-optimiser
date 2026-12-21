# TCE Cabinets — one-click dimensions (plan runs per wall + elevation heights).
# Everything goes in one 'TCE dimensions' group, rebuilt each time, on two tags so plan dims and
# heights can be switched off separately.
module TCE
  module Cabinets
    class << self
      def dims_group
        Sketchup.active_model.entities.grep(Sketchup::Group).find { |g| g.get_attribute(DICT, 'dims') }
      end

      def tag(name)
        l = Sketchup.active_model.layers
        l[name] || l.add(name)
      end

      # Both faces of every wall: [face start, unit direction, room normal, length, wall geom]
      def wall_faces
        walls.flat_map do |g|
          w = wall_geom(g)
          next [] if w[:len] <= 0
          back = along(w[:s], w[:n].reverse, w[:t])
          [w.merge(face: :room), w.merge(s: back, n: w[:n].reverse, face: :back)]
        end
      end

      # Units standing against a wall face, with where they sit along it (inches from the face start).
      def units_on(f)
        model = Sketchup.active_model
        model.active_entities.grep(Sketchup::ComponentInstance).select { |e| cabinet?(e) }.filter_map do |e|
          c = JSON.parse(e.definition.get_attribute(DICT, 'cab'))
          t = e.transformation
          y = t.yaxis
          next unless y.dot(f[:n]) < -0.99
          back = along(t.origin, y, mm(c['D']))
          next unless f[:s].vector_to(back).dot(f[:n]).abs < 30.mm
          a = f[:s].vector_to(t.origin).dot(f[:d])
          b = f[:s].vector_to(along(t.origin, t.xaxis, mm(c['W']))).dot(f[:d])
          a, b = [a, b].minmax
          # end panels / fillers widen the unit along the wall
          left, right = t.xaxis.dot(f[:d]) > 0 ? [extra(c, 'left'), extra(c, 'right')] : [extra(c, 'right'), extra(c, 'left')]
          { c: c, a: a - mm(left), b: b + mm(right), wall: c['type'] == 'wall', e: e }
        end
      end

      def dim(ents, p1, p2, off, layer)
        return if p1.distance(p2) < 1.mm
        d = ents.add_dimension_linear(p1, p2, off)
        d.layer = layer if d && d.respond_to?(:layer=)
        d
      end

      # A chain of dimensions along the face at the given offset into the room (negative = behind the wall).
      def chain(ents, f, stops, off, z, layer)
        stops = stops.map { |v| v.clamp(0, f[:len]) }.uniq { |v| (v * 100).round }.sort
        base = along(f[:s], Geom::Vector3d.new(0, 0, 1), z)
        ov = f[:n].clone
        ov.length = off.abs
        ov = ov.reverse if off < 0
        stops.each_cons(2) { |u0, u1| dim(ents, along(base, f[:d], u0), along(base, f[:d], u1), ov, layer) }
      end

      # Plan chains for every wall face into ents (no operation of its own).
      def plan_dims(ents, faces)
        plan = tag('TCE plan dimensions')
        count = 0
        faces.each do |f|
          us = units_on(f)
          next if f[:face] == :back && us.empty?
          if f[:face] == :room
            # behind the wall: overall length, then the windows and doors
            chain(ents, f, [0, f[:len]], -(f[:t] + mm(550)), 0, plan)
            holes = openings_of(f[:g]).select { |o| %w[window door].include?(o['type']) }
            unless holes.empty?
              stops = [0, f[:len]] + holes.flat_map { |o| [mm(o['at'].to_f), mm(o['at'].to_f + o['w'].to_f)] }
              chain(ents, f, stops, -(f[:t] + mm(300)), 0, plan)
            end
          end
          [us.reject { |u| u[:wall] }, us.select { |u| u[:wall] }].each_with_index do |row, i|
            next if row.empty?
            depth = us.map { |u| mm(u[:c]['D'].to_f) }.max
            stops = [0, f[:len]] + row.flat_map { |u| [u[:a], u[:b]] }
            z = i.zero? ? 0 : mm(row.map { |u| u[:c]['wz'].to_f + u[:c]['H'].to_f }.max)
            chain(ents, f, stops, depth + mm(250 + 250 * i), z, plan)
            count += row.size
          end
        end
        count
      end

      # Plan dimensions only (the Drawings button does elevations and scenes too).
      def dimension_room
        model = Sketchup.active_model
        faces = wall_faces
        if faces.empty?
          UI.messagebox('Draw the walls first (Draw walls button), then Dimensions measures each wall and the units on it.')
          return
        end
        model.start_operation('TCE: dimensions', true)
        grp = fresh_dims_group
        n = plan_dims(grp.entities, faces)
        grp.locked = true
        model.commit_operation
        n
      end

      def fresh_dims_group
        old = dims_group
        if old
          old.locked = false
          old.erase!
        end
        grp = Sketchup.active_model.entities.add_group
        grp.name = 'TCE dimensions'
        grp.set_attribute(DICT, 'dims', true)
        grp
      end
    end
  end
end
