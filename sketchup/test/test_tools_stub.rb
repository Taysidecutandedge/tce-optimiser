# ruby test/test_tools_stub.rb : the walls tool, openings, project settings and the placing tool's
# snapping against a fake SketchUp API with real vector maths (inches inside, like SketchUp).
require 'json'
$calls = []
def file_loaded?(_f) = false
def file_loaded(_f) = nil
class Numeric
  def mm = to_f / 25.4
  def to_mm = to_f * 25.4
  def to_l = to_f
end
class String; def to_l = (Float(self) rescue raise(ArgumentError)).mm; end
COPY_MODIFIER_KEY = 17
GL_LINES = 1; GL_LINE_LOOP = 2; GL_QUADS = 3
module Geom
  class Vector3d
    attr_reader :x, :y, :z
    def initialize(x = 0, y = 0, z = 0) = (@x, @y, @z = x.to_f, y.to_f, z.to_f)
    def cross(o) = Vector3d.new(y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x)
    def dot(o) = x * o.x + y * o.y + z * o.z
    def length = Math.sqrt(dot(self))
    def length=(l)
      k = l / length; @x *= k; @y *= k; @z *= k
    end
    def valid? = length > 1e-9
    def parallel?(o) = cross(o).length < 1e-6
    def reverse = Vector3d.new(-x, -y, -z)
    def normalize = Vector3d.new(x / length, y / length, z / length)
    def normalize! = (l = length; @x /= l; @y /= l; @z /= l; self)
    def clone = Vector3d.new(x, y, z)
    def to_a = [x, y, z]
  end
  class Point3d
    attr_reader :x, :y, :z
    def initialize(x = 0, y = 0, z = 0) = (@x, @y, @z = x.to_f, y.to_f, z.to_f)
    def offset(v, d = nil)
      return clone if d && d.to_f.zero?
      raise ArgumentError, 'negative offset length (not safe in SketchUp)' if d && d.to_f < 0
      v = v.normalize.tap { |u| u.length = d.to_f.abs }.then { |u| d.to_f < 0 ? u.reverse : u } if d
      Point3d.new(x + v.x, y + v.y, z + v.z)
    end
    def vector_to(p) = Vector3d.new(p.x - x, p.y - y, p.z - z)
    def distance(p) = vector_to(p).length
    def +(v) = Point3d.new(x + v.x, y + v.y, z + v.z)
    def clone = Point3d.new(x, y, z)
    def transform(t) = t.apply(self)
  end
  class Transformation
    attr_reader :origin, :xaxis, :yaxis
    def initialize(o = Point3d.new, xa = Vector3d.new(1, 0, 0), ya = Vector3d.new(0, 1, 0)) = (@origin, @xaxis, @yaxis = o, xa, ya)
    def self.axes(o, xa, ya, _z) = new(o, xa, ya)
    def self.translation(v) = (@last = v; T.new(v))
    def *(o) = o.is_a?(T) ? Transformation.new(o.apply(origin), xaxis, yaxis) : (o.is_a?(Transformation) ? o : o)
    def apply(p) = origin.offset(xaxis, p.x).offset(yaxis, p.y)
  end
  class T < Transformation
    def initialize(v) = (super(); @v = v)
    def apply(p) = p + @v
    def *(o) = Transformation.new(o.origin + @v, o.xaxis, o.yaxis)
  end
  class BoundingBox
    def initialize = (@p = [])
    def add(p) = @p << p
    def corner(_i) = Point3d.new
    def center = Point3d.new(1500.mm, 1000.mm, 0)
    def width = 3000.mm
    def height = 2000.mm
    def empty? = @p.empty?
  end
end
module Sketchup
  def self.platform = :platform_win
  def self.add_observer(_o) = true
  def self.active_model = ($model ||= Model.new)
  def self.status_text=(_s); end
  def self.vcb_label=(_s); end
  def self.vcb_value=(_s); end
  def self.install_from_archive(p, _d) = ($installed = p)
  class SelectionObserver; end
  class AppObserver; end
  class Color; def initialize(*a) = (@a = a); end
  class Material; attr_accessor :color, :name, :alpha; def initialize(n) = (@name = n); end
  class Materials; def initialize = (@h = {}); def [](n) = @h[n]; def add(n) = (@h[n] = Material.new(n)); end
  class Face
    def initialize(n) = (@n = n)
    def normal = @n
    def pushpull(d) = $calls << [:pushpull, d]
    def reverse! = (@n = @n.reverse)
  end
  module Attr
    def set_attribute(d, k, v) = ((@attrs ||= {})[[d, k]] = v)
    def get_attribute(d, k) = (@attrs || {})[[d, k]]
  end
  class Entities
    attr_reader :items
    include Enumerable
    def initialize = (@items = [])
    def each(&b) = @items.each(&b)
    def add_group = (g = Group.new; @items << g; g)
    def add_face(*pts) = (f = Face.new(Geom::Vector3d.new(0, 0, -1)); @items << f; f)
    def clear! = @items.clear
    def add_instance(d, t) = (i = ComponentInstance.new(d, t); @items << i; i)
    def add_dimension_linear(a, b, off) = (x = Dim.new(a, b, off); @items << x; x)
    def add_text(s, p) = (x = Text.new(s, p); @items << x; x)
    def to_a = @items
  end
  class Text; attr_accessor :layer, :leader_type; attr_reader :text, :point; def initialize(s, p) = (@text, @point = s, p); def set_attribute(*); end; end
  class Dim; attr_accessor :layer; attr_reader :a, :b, :off; def initialize(a, b, o) = (@a, @b, @off = a, b, o); def length = a.distance(b); end
  class Layer; attr_accessor :name, :visible; def initialize(n) = (@name = n; @visible = true); def visible? = @visible; def ==(o) = o.is_a?(String) ? name == o : equal?(o); end
  class Layers; def initialize = (@h = {}); def [](n) = @h[n]; def add(n) = (@h[n] = Layer.new(n)); def to_a = @h.values; end
  class Camera; attr_accessor :perspective; attr_reader :eye, :target, :up; def initialize(e, t, u) = (@eye, @target, @up = e, t, u); end
  class Page; attr_reader :name, :vis, :cam; def initialize(n) = (@name = n); def update(*) = (@vis = Sketchup.active_model.layers.to_a.select(&:visible?).map(&:name); @cam = Sketchup.active_model.active_view.camera); end
  class Pages; attr_accessor :selected_page; def initialize = (@l = []); def [](n) = @l.find { |p| p.name == n }; def add(n) = (p = Page.new(n); @l << p; p.update; p); def to_a = @l; end
  class Group
    include Attr; attr_accessor :name, :material, :locked, :layer
    def bounds = Geom::BoundingBox.new
    def erase! = Sketchup.active_model.entities.items.delete(self)
    @@pid = 100
    def initialize = (@pid = (@@pid += 1))
    def persistent_id = @pid
    def locked? = !!@locked
    def entities = (@e ||= Entities.new)
    def valid? = true
  end
  class ComponentDefinition
    include Attr; attr_accessor :name, :description; attr_reader :instances
    def initialize(n) = (@name = n; @instances = [])
    def entities = (@e ||= Entities.new)
    def image? = false
    def count_instances = @instances.size
    def valid? = true
    def bounds = Geom::BoundingBox.new
  end
  class ComponentInstance
    include Attr; attr_accessor :name, :definition, :transformation, :hidden, :layer
    def initialize(d, t = Geom::Transformation.new) = (@definition = d; @transformation = t; @name = ''; d.instances << self)
    def make_unique = self
    def persistent_id = 42
    def parent = Sketchup.active_model
    def valid? = true
  end
  class Definitions
    include Enumerable
    def initialize = (@l = [])
    def add(n) = (d = ComponentDefinition.new(n); @l << d; d)
    def each(&b) = @l.each(&b)
    def unique_name(n) = n
    def remove(d) = @l.delete(d)
  end
  class Selection; def to_a = $sel || []; def size = to_a.size; def clear = ($sel = []); def add(e) = ($sel = [e]); def add_observer(_o) = true; def remove_observer(_o) = true; end
  class Model
    include Attr
    attr_reader :materials, :definitions, :selection, :entities, :tool
    def initialize = (@materials = Materials.new; @definitions = Definitions.new; @selection = Selection.new; @entities = Entities.new)
    def active_entities = @entities
    def start_operation(*) = $calls << [:start]
    def commit_operation = $calls << [:commit]
    def abort_operation = $calls << [:abort]
    def select_tool(t) = (@tool&.deactivate(View.new) if t.nil? && @tool.respond_to?(:deactivate); @tool = t; t&.activate)
    def find_entity_by_persistent_id(i) = @entities.find { |e| e.persistent_id == i }
    def active_path = nil
    def layers = (@layers ||= Layers.new)
    def pages = (@pages ||= Pages.new)
    attr_accessor :path
    def save(*) = ($saved = true)
    def active_view = (@view ||= View.new)
  end
  class InputPoint
    def pick(_v, x, y) = (@p = Geom::Point3d.new(x.mm, y.mm, 0))
    def position = @p
    def display? = false
    def tooltip = ''
  end
  class View; attr_accessor :line_width, :drawing_color, :camera; def zoom(_e) = nil; def invalidate; end; def tooltip=(_t); end; def draw(_m, pts) = ($drawn = ($drawn || 0) + pts.size); end
end
module UI
  class HtmlDialog
    STYLE_DIALOG = 1
    def initialize(*) = ($dialogs = ($dialogs || 0) + 1)
    def visible? = @shown
    def show = (@shown = true)
    def close = (@shown = false)
    def method_missing(*) = nil
    def respond_to_missing?(*) = true
  end
  def self.openpanel(*) = '/tmp/new.rbz'
  def self.inputbox(_p, d, *) = ($inputs || d)
  def self.start_timer(*, &b) = b.call
  class Command; attr_accessor :small_icon, :large_icon, :tooltip, :status_bar_text; def initialize(_n, &_b); end; end
  class Toolbar; def initialize(_n); end; def add_item(_c); end; def add_separator; end; def restore; end; end
  class Menu
    attr_reader :items
    def initialize = (@items = {})
    def add_submenu(_n) = self
    def add_item(c, &b) = (@items[c.is_a?(String) ? c : c.object_id] = b)
    def add_separator; end
  end
  def self.add_context_menu_handler(&b) = (($ctx ||= []) << b)
  def self.menu(_n) = Menu.new
  def self.messagebox(m) = ($calls << [:msg, m])
  def self.openURL(u) = ($opened = u)
end
load File.expand_path('../src/tce_cabinets/main.rb', __dir__)
C = TCE::Cabinets
C.const_set(:VERSION, 'test') unless C.const_defined?(:VERSION)
m = Sketchup.active_model
V = Sketchup::View.new
def ok(cond, what) = (raise "FAIL: #{what}" unless cond; puts "ok  #{what}")
def near(a, b, tol = 0.6) = (a - b).abs < tol

# project settings
# a room drawn clockwise: thickness still ends up outside
cw = C::WallTool.new
m.select_tool(cw)
cw.onLButtonDown(0, 10000, 0, V)
cw.onMouseMove(0, 10000, 900, V); cw.onUserText('2000', V)
cw.onMouseMove(0, 11500, 2000, V); cw.onUserText('3000', V)
cw.onMouseMove(0, 13000, 1000, V); cw.onUserText('2000', V)
cw.onMouseMove(0, 11000, 0, V); cw.onUserText('3000', V)
cwalls = C.walls.last(4)
g = C.wall_geom(cwalls[0]) # runs +Y along x=10000; room is +X
ok cwalls.size == 4 && near(g[:n].x, 1, 0.01), 'clockwise room: thickness flipped to the outside'
cwalls.each { |w| m.entities.items.delete(w) }
# clockwise again, last length typed 40mm short: still closes the room (and flips the thickness out)
cw = C::WallTool.new
m.select_tool(cw)
cw.onLButtonDown(0, 10000, 0, V)
cw.onMouseMove(0, 10000, 900, V); cw.onUserText('2000', V)
cw.onMouseMove(0, 11500, 2000, V); cw.onUserText('3000', V)
cw.onMouseMove(0, 13000, 1000, V); cw.onUserText('2000', V)
cw.onMouseMove(0, 11000, 0, V); cw.onUserText('2960', V)
cwalls = C.walls.last(4)
ok near(C.wall_geom(cwalls[0])[:n].x, 1, 0.01) && near(C.wall_geom(cwalls[3])[:e].x.to_mm, 10000, 0.5), 'a last wall typed a bit short still closes the room the right way round'
cwalls.each { |w| m.entities.items.delete(w) }
# clockwise U of 3 walls, then Esc (room not closed): thickness, skirting and coving still go the right way
cw = C::WallTool.new
m.select_tool(cw)
cw.onLButtonDown(0, 10000, 0, V)
cw.onMouseMove(0, 10000, 900, V); cw.onUserText('2000', V)
cw.onMouseMove(0, 11500, 2000, V); cw.onUserText('3000', V)
cw.onMouseMove(0, 13000, 1000, V); cw.onUserText('2000', V)
cw.onCancel(0, V)
cwalls = C.walls.last(3)
ok near(C.wall_geom(cwalls[0])[:n].x, 1, 0.01) && near(C.wall_geom(cwalls[1])[:n].y, -1, 0.01), 'open run stopped with Esc: room side is inside the bend'
C.flip_walls([cwalls[0]])
ok near(C.wall_geom(cwalls[0])[:n].x, -1, 0.01), 'Swap room side flips one wall'
cwalls.each { |w| m.entities.items.delete(w) }

ok C.project['wallT'] == 100 && C.project['cornerGap'] == 30, 'project defaults'
ok C.project['coveH'] == 0, 'coving off by default'
C.save_project('ceil' => 2500, 'junk' => 5, 'wallT' => 'x', 'coveH' => 100)
ok C.project['ceil'] == 2500 && C.project['wallT'] == 100 && !C.project.key?('junk'), 'project save keeps only known numbers'

# walls tool: room 3000 x 2000, drawn anticlockwise from 0,0 (room on the left = inside)
wt = C::WallTool.new
m.select_tool(wt)
wt.onLButtonDown(0, 0, 0, V)                 # first corner
wt.onMouseMove(0, 2000, 30, V)               # mostly along red: locks to X
wt.onUserText('3000', V)
wt.onMouseMove(0, 3000, 1500, V); wt.onUserText('2000', V)
wt.onMouseMove(0, 1000, 2000, V); wt.onUserText('3000', V)
wt.onMouseMove(0, 0, 900, V); wt.onUserText('2000', V)
ws = C.walls
ok ws.size == 4, '4 walls drawn by typed lengths'
g0 = C.wall_geom(ws[0])
ok near(g0[:len].to_mm, 3000) && near(g0[:n].y, 1, 0.01), 'first wall 3000 along red, room side +Y'
ok ws[0].get_attribute('tce_wall', 'ext1') == 100 && ws[3].get_attribute('tce_wall', 'ext1') == 100, 'outside corners squared off (incl. closing corner)'
ok ws.all?(&:locked?), 'walls locked'
ok m.tool.nil?, 'tool finished when the room closed'

# second room closed by clicking near the first corner, with the full-height preview drawn
wt = C::WallTool.new
m.select_tool(wt)
wt.onLButtonDown(0, 5000, 0, V)
wt.onMouseMove(0, 7000, 0, V); wt.onUserText('2000', V)
wt.onMouseMove(0, 7000, 1500, V); wt.onUserText('1500', V)
wt.onMouseMove(0, 5000, 1500, V); wt.onUserText('2000', V)
wt.onMouseMove(0, 5000, 60, V)       # 60mm short of the first corner
$drawn = 0; wt.draw(V)
ok $drawn >= 24, 'full-height wall preview drawn'
wt.onLButtonDown(0, 5000, 60, V)
ok C.walls.size == 8 && m.tool.nil?, 'clicking near the first corner closes the room'
C.walls.last(4).each { |g| g.locked = false; Sketchup.active_model.entities.items.delete(g) }

# openings
C.add_opening(ws[0], { 'type' => 'window', 'at' => 1000, 'w' => 1200, 'h' => 1200, 'sill' => 1050 })
blocks = ws[0].entities.items.size
win = ws[0].entities.items.find { |e| e.is_a?(Sketchup::Group) && e.name == 'Window' }
ok blocks == 7 && win && win.entities.items.size == 7, "window: wall in 4 blocks round the hole + a real window (frame, mullion, glass, board)"
ok win.entities.items.any? { |e| e.material&.name == 'TCE glass' }, 'window has glass'
C.add_opening(ws[0], { 'type' => 'door', 'at' => 2300, 'w' => 600, 'h' => 2000 })
door = ws[0].entities.items.find { |e| e.is_a?(Sketchup::Group) && e.name == 'Door' }
ok door && door.entities.items.any? { |e| e.material&.name == 'TCE door' }, 'door has lining, leaf and architraves'
C.remove_opening(ws[0], 1)
blocks = ws[0].entities.items.size
C.add_opening(ws[0], { 'type' => 'pipebox', 'at' => 0, 'w' => 150, 'd' => 150, 'h' => 2400 })
ok ws[0].entities.items.size == blocks + 1 && C.wall_info(ws[0])[:openings].size == 2, 'pipe box added on the room side'
C.remove_opening(ws[0], 0)
ok C.openings_of(ws[0]).map { |o| o['type'] } == ['pipebox'], 'opening removed'
$sel = [ws[1]]
ok C.selected_wall == ws[1] && C.wall_by_pid(ws[1].persistent_id) == ws[1], 'wall found by selection and pid'

# placing tool: base 600x560 next to the first wall (room face y=0, room +Y)
def unit(w, type = 'base', d = 560)
  { 'name' => "#{type} #{w}", 'c' => { 'type' => type, 'W' => w, 'D' => d, 't' => 18, 'H' => 720, 'leg' => 150, 'wz' => 1400 }, 'mats' => {}, 'boxes' => [] }
end
C.place(unit(600))
pt = m.tool
ok pt.is_a?(C::PlaceTool), 'Place starts the snapping tool'
pt.onMouseMove(0, 25 + 300, 200, V)   # mouse near the start corner: snaps into the wall end
tr = pt.instance_variable_get(:@tr)
ok near(tr.origin.x.to_mm, 600) && near(tr.origin.y.to_mm, 560) && near(tr.yaxis.y, -1, 0.01), "turned onto the wall, back on the wall face, into the corner (origin #{tr.origin.x.to_mm.round},#{tr.origin.y.to_mm.round})"
pt.onLButtonDown(0, 0, 0, V)
u1 = m.entities.items.grep(Sketchup::ComponentInstance).last
ok u1 && m.tool.nil? && $sel == [u1], 'click drops it and selects it'

C.place(unit(500))
pt = m.tool
pt.onMouseMove(0, 600 + 250 + 40, 300, V) # 40mm off the first unit: clicks tight to it
tr = pt.instance_variable_get(:@tr)
ok near(tr.origin.x.to_mm, 1100) && near(tr.origin.y.to_mm, 560), "snaps tight to the unit beside it (origin x #{tr.origin.x.to_mm.round})"
pt.onUserText('20', V)
u2 = m.entities.items.grep(Sketchup::ComponentInstance).last
ok near(u2.transformation.origin.x.to_mm, 1120), "typed 20 leaves a 20 gap (x #{u2.transformation.origin.x.to_mm.round})"

# wall unit on the second wall (x=3000, room -X) near the corner with the base run: corner gap only between same tier
C.place(unit(600, 'wall', 300))
pt = m.tool
pt.onMouseMove(0, 2900, 320, V)
tr = pt.instance_variable_get(:@tr)
ok near(tr.yaxis.x, 1, 0.01) && near(tr.origin.x.to_mm, 2700), "wall unit turns onto the right-hand wall (x #{tr.origin.x.to_mm.round})"
ok near(tr.origin.y.to_mm, 600) || near(tr.origin.y.to_mm, 0), "and snaps to that wall's end (y #{tr.origin.y.to_mm.round})"
pt.onCancel(0, V)
ok m.definitions.none? { |d| d.name == 'wall 600' }, 'Esc while placing leaves no stray definition'

# moving a placed unit
$sel = [u2]
C.start_tool('move')
ok m.tool.is_a?(C::PlaceTool) && u2.hidden, 'Move unit picks up the selected unit'
m.tool.onMouseMove(0, 2000, 250, V); m.tool.onLButtonDown(0, 0, 0, V)
ok !u2.hidden && m.entities.items.grep(Sketchup::ComponentInstance).size == 2, 'moved without making a copy'
# dimensions: wall run + heights
ok m.entities.items.any? { |e| e.is_a?(Sketchup::Group) && e.name == 'TCE floor' }, 'closing the room made a floor'
n = C.dimension_room
dg = C.dims_group
dl = dg.entities.items.grep(Sketchup::Dim)
lens = dl.select { |d| d.layer.name == 'TCE plan dimensions' }.map { |d| d.length.to_mm.round }
ok n >= 2 && lens.include?(3000), "overall wall length dimensioned (#{lens.sort.uniq.first(12).join(', ')})"
ok lens.include?(600), 'unit widths along the wall dimensioned'
C.dimension_room
ok m.entities.items.count { |e| e.is_a?(Sketchup::Group) && e.get_attribute('tce', 'dims') } == 1, 'running it again replaces the old dimensions'
# update in place: install the picked .rbz and load the code again, no restart
C.show_panel
C.start_tool('update')
ok $installed == '/tmp/new.rbz' && $dialogs == 2 && C.respond_to?(:dimension_room) && C::VERSION =~ /\A\d+\.\d+\.\d+\z/, "Update installs the .rbz, reloads the code and reopens the panel (v#{C::VERSION})"
# drawings: scenes + elevation and side dimensions, walls on/off
runs = C.make_drawings
names = m.pages.to_a.map(&:name)
ok runs >= 1 && names.include?('Plan') && names.include?('Elevation A') && names.include?('Side A'), "scenes made: #{names.join(', ')}"
el = m.pages['Elevation A']
ok el.vis.include?('TCE wall A') && el.vis.include?('TCE units A') && !el.vis.include?('TCE wall B') && !el.vis.include?('TCE plan dimensions'), "elevation A shows only wall A, its units and its dims (#{el.vis.join(', ')})"
ok el.cam.perspective == false && m.pages['Plan'].cam.perspective == false, 'scenes are flat (parallel projection)'
eg = C.dims_group.entities.items.find { |e| e.is_a?(Sketchup::Group) && e.name == 'Elevation A' }
ed = eg.entities.items.grep(Sketchup::Dim)
w = ed.select { |d| (d.a.z - d.b.z).abs < 0.01 }.map { |d| d.length.to_mm.round }
h = ed.select { |d| (d.a.z - d.b.z).abs > 0.01 }.map { |d| d.length.to_mm.round }
ok w.include?(600) && w.include?(500) && h.include?(150) && h.include?(720) && h.include?(38), "elevation widths #{w.join('/')} and heights #{h.join('/')}"
sd = C.dims_group.entities.items.find { |e| e.is_a?(Sketchup::Group) && e.name == 'Side A' }.entities.items.grep(Sketchup::Dim).map { |d| d.length.to_mm.round }
lt = eg.entities.items.grep(Sketchup::Text)
ok lt.size >= 2 && lt.first.text.start_with?('1 ') && lt.all? { |t| t.leader_type == 0 }, "units numbered on the elevation: #{lt.map(&:text).join(' | ')}"
ok sd.include?(560) && sd.include?(18) && sd.include?(598), "side depths #{sd.uniq.join('/')} (carcass, door, worktop)"
ok m.entities.items.grep(Sketchup::ComponentInstance).all? { |e| e.layer && e.layer.name.start_with?('TCE units') }, 'units tagged by wall'
ok C.toggle_walls == false && m.layers['TCE wall A'].visible? == false && m.layers['TCE floor'].visible? == false, 'Walls on/off hides walls and floor'
ok C.toggle_walls == true, 'and shows them again'
# skirting and coving, walls/dims on-off, change boards
sk = ws[0].entities.items.find { |e| e.is_a?(Sketchup::Group) && e.name == 'Skirting' }
cv = ws[0].entities.items.find { |e| e.is_a?(Sketchup::Group) && e.name == 'Coving' }
ok sk && cv && sk.entities.items.size >= 1, 'walls get skirting and coving'
C.set_wall_trim(ws[0], 'cove', false)
ok ws[0].entities.items.none? { |e| e.is_a?(Sketchup::Group) && e.name == 'Coving' } && ws[1].entities.items.any? { |e| e.is_a?(Sketchup::Group) && e.name == 'Coving' }, 'coving off on one wall only'
ok C.wall_info(ws[0])[:cove] == false && C.wall_info(ws[0])[:skirt] == true, 'wall panel sees the per-wall trims'
C.set_wall_trim(ws[0], 'cove', true)
C.save_project('coveH' => 0)
ok ws[0].entities.items.none? { |e| e.is_a?(Sketchup::Group) && e.name == 'Coving' }, 'coving 0 = none, walls redrawn'
$sel = [ws[2]]
ok C.toggle_walls == :some && !m.layers['TCE wall C'].visible? && m.layers['TCE wall A'].visible?, 'Walls on/off with a wall selected hides just that wall'
$sel = []
ok C.toggle_walls == true && m.layers['TCE wall C'].visible?, 'with nothing selected it shows them all again'
C.make_drawings
ok C.toggle_dims == false && !m.layers['TCE plan dimensions'].visible?, 'Dimensions on/off hides dimensions'
ok C.toggle_dims == true && m.layers['TCE plan dimensions'].visible?, 'and shows them'
$js = []
C.define_singleton_method(:js) { |code| $js << code }
C.define_singleton_method(:panel_js) { |code| $js << code }
$sel = m.entities.items.grep(Sketchup::ComponentInstance)
C.bulk_request('changes' => { 'fmat' => 'Egger W1000 Premium White' }, 'all' => false)
ok $js.last.start_with?('TCEUI.bulk(') && $js.last.include?('W1000'), 'Change boards sends the selected units to the panel'
# fill a gap and worktops
u1 = m.entities.items.grep(Sketchup::ComponentInstance).first
gl = C.gap_beside(u1, 'left'); gr = C.gap_beside(u1, 'right')
ok gr.round == 0 && gl > 100, "gaps beside the corner unit: right #{gr.round}, left #{gl.round}"
$sel = [u1]; $js = []; $inputs = ['left', '2']
n = C.fill_gap
items = JSON.parse($js.last[/TCEUI\.fill\((.*)\)\z/m, 1])
ok n == 2 && items.all? { |i| (i['c']['W'] * 2 - gl.floor).abs <= 1 }, "Fill makes 2 equal units (#{items.map { |i| i['c']['W'] }.join(' + ')}) for the #{gl.round}mm gap"
before = m.entities.items.grep(Sketchup::ComponentInstance).size
C.place_many(items.map { |i| i.merge('boxes' => [], 'mats' => {}) })
after = m.entities.items.grep(Sketchup::ComponentInstance)
f0, = C.face_of(u1)
xs = C.units_on(f0).map { |u| [u[:a].to_mm.round, u[:b].to_mm.round] }.sort
ok after.size == before + 2 && xs.each_cons(2).all? { |p, q| q[0] >= p[1] - 1 }, "filled units sit side by side on the wall without overlapping #{xs.inspect}"
wl = C.make_worktops
ok wl.size >= 1 && wl.first[:depth] == 560 + 18 + 20 && wl.first[:thickness] == 38, "worktops over the base run #{wl.inspect}"
ok C.worktop_group && C.make_worktops && m.entities.items.count { |e| e.is_a?(Sketchup::Group) && e.get_attribute('tce', 'worktops') } == 1, 'pressing Worktops again replaces them'
# right-click menu, copy/paste settings, swap hinges
ok $ctx && $ctx.size == 1, 'right-click handler added once'
cm = UI::Menu.new; $sel = [u1]; $ctx.first.call(cm)
ok %w[Edit\ in\ TCE\ panel Copy\ unit\ settings Swap\ hinge\ side Fill\ gap\ beside\ this\ unit].all? { |t| cm.items.key?(t) }, "right-click on a unit: #{cm.items.keys.grep(String).join(', ')}"
src = JSON.parse(u1.definition.get_attribute('tce', 'cab')).merge('mat' => 'Egger H1145 ST10 Natural Bardolino Oak', 'fmat' => 'Egger U999 ST2 Black', 'hdl' => 'gola', 'hs' => 'left')
u1.definition.set_attribute('tce', 'cab', JSON.generate(src))
ok C.copy_settings && C.clip?, 'Copy unit settings'
cm = UI::Menu.new; $ctx.first.call(cm)
ok cm.items.keys.grep(String).any? { |t| t.start_with?('Paste boards & finish from') }, 'paste items show after a copy'
others = m.entities.items.grep(Sketchup::ComponentInstance).reject { |e| e == u1 }
$sel = others; $js = []
C.paste_settings(:finish)
pl = JSON.parse($js.last[/TCEUI\.bulk\((.*), (\{.*\})\)\z/m, 1]); ch = JSON.parse($js.last[/TCEUI\.bulk\((.*), (\{.*\})\)\z/m, 2])
ok pl.size == others.size && ch['mat'] == src['mat'] && ch['fmat'] == src['fmat'] && ch['hdl'] == 'gola' && !ch.key?('W') && !ch.key?('type'), "Paste boards & finish sends #{pl.size} units with #{ch.keys.join(',')}"
C.paste_settings(:all)
ch = JSON.parse($js.last[/TCEUI\.bulk\((.*), (\{.*\})\)\z/m, 2])
ok !ch.key?('W') && !ch.key?('H') && !ch.key?('hs') && ch.key?('mat'), 'Paste all but size keeps each unit\'s size and hinge side'
$sel = [u1]; $js = []
C.swap_hinges
it = JSON.parse($js.last[/TCEUI\.bulk\((.*), \{\}\)\z/m, 1]).first
ok it['c']['hs'] == (src['hs'] == 'right' ? 'left' : 'right'), "Swap hinge side #{src['hs'].inspect} -> #{it['c']['hs']}"
wsel = m.entities.items.select { |e| C.wall?(e) }.first(1)
$sel = wsel; cm = UI::Menu.new; $ctx.first.call(cm)
ok cm.items.key?('Hide this wall') && cm.items.key?('Show all walls'), 'right-click on a wall'
cm.items['Hide this wall'].call
$sel = []; C.show_all_walls
ok m.layers.to_a.select { |l| l.name.start_with?('TCE wall ') }.all?(&:visible?), 'Show all walls'
# send to LayOut (stub LayOut API)
module Geom; class Bounds2d; attr_reader :a; def initialize(*a) = (@a = a); end; class Point2d; def initialize(*); end; end; end
module Layout
  class SketchUpModel
    HYBRID_RENDER = 1
    attr_accessor :current_scene, :render_mode, :perspective, :scale, :preserve_scale_on_resize
    attr_reader :bounds
    def initialize(p, b) = (@p = p; @bounds = b)
    def scenes = ['Last saved SketchUp View'] + Sketchup.active_model.pages.to_a.map(&:name)
  end
  class Rectangle; def initialize(*); end; end
  class FormattedText; ANCHOR_TYPE_TOP_LEFT = 0; attr_reader :s; def initialize(s, *) = (@s = s); def style = (raise 'no style'); end
  class Page; attr_accessor :name; attr_reader :ents; def initialize(n) = (@name = n; @ents = []); end
  class Pages; def initialize = (@l = [Page.new('Page 1')]); def first = @l.first; def add(n) = (p = Page.new(n); @l << p; p); def to_a = @l; end
  class PageInfo; attr_accessor :width, :height; end
  class Document
    attr_reader :pages, :page_info, :saved
    def initialize = (@pages = Pages.new; @page_info = PageInfo.new; $lodoc = self)
    def layers = [:l]
    def add_entity(e, _l, pg) = pg.ents << e
    def save(p) = (@saved = p)
  end
end
m.path = ''
ok C.send_to_layout.nil? && $calls.last[1].include?('Save the SketchUp model'), 'LayOut asks for the model to be saved first'
m.path = '/jobs/Smith kitchen.skp'
out = C.send_to_layout
pgs = $lodoc.pages.to_a
vps = pgs.map { |pg| pg.ents.grep(Layout::SketchUpModel).first }
ok out == '/jobs/Smith kitchen drawings.layout' && $saved && $opened.include?('Smith kitchen drawings.layout'), "LayOut file written next to the model: #{out}"
ok pgs.map(&:name) == ['Plan', 'Elevation A', 'Side A'] || pgs.map(&:name).first == 'Plan' && pgs.size == C.drawing_scenes(m).size, "a page per scene: #{pgs.map(&:name).join(', ')}"
ok vps.all? { |v| v && v.scenes[v.current_scene] == pgs[vps.index(v)].name && v.perspective == false }, 'each viewport shows its own scene, flat'
ok vps[1].scale && (1.0 / vps[1].scale).round == 20 && vps[0].scale && (1.0 / vps[0].scale).round == 10, "scales plan 1:#{(1.0 / vps[0].scale).round}, elevation 1:#{(1.0 / vps[1].scale).round}"
tx = pgs.first.ents.grep(Layout::FormattedText).map(&:s)
ok tx.include?('Tayside Cut & Edge') && tx.include?('Job: Smith kitchen') && tx.any? { |t| t.start_with?('Scale: 1:') }, "title block: #{tx.first(5).join(' / ')}"
puts 'tools stub: all ok'
