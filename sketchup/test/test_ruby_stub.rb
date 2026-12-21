# ruby test/test_ruby_stub.rb : runs main.rb against a tiny fake SketchUp API to catch typos and
# wrong method names before Rob installs it. It does not prove the geometry; SketchUp does that.
require 'json'
$calls = []
def file_loaded?(_f) = false
def file_loaded(_f) = nil
class Numeric; def mm = self / 25.4; end
module Geom
  class Vector3d
    attr_reader :x, :y, :z
    def initialize(x, y, z) = (@x, @y, @z = x.to_f, y.to_f, z.to_f)
    def cross(o) = Vector3d.new(y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x)
    def valid? = (x.abs + y.abs + z.abs) > 1e-9
    def parallel?(o) = !cross(o).valid?
  end
  class Point3d
    attr_reader :x, :y, :z
    def initialize(x, y, z) = (@x, @y, @z = x, y, z)
    def offset(v, d) = Point3d.new(x + v.x * d, y + v.y * d, z + v.z * d)
  end
end
module Geom
  class Transformation
    def self.translation(v) = ($tr = v; new)
    def initialize(*) = nil
    def *(o) = o
  end
end
module Sketchup
  def self.platform = :platform_win
  def self.add_observer(_o) = true
  def self.active_model = ($model ||= Model.new)
  class SelectionObserver; end
  class InputPoint; end
  class AppObserver; end
  class Color; def initialize(*a) = (@a = a); end
  class Texture; attr_accessor :size; end
  class Material
    attr_accessor :color, :name; attr_reader :texture
    def initialize(n) = (@name = n)
    def texture=(_p); @texture = Texture.new; end
  end
  class Materials
    def initialize = (@h = {})
    def [](n) = @h[n]
    def add(n) = (@h[n] = Material.new(n))
  end
  class Vertex; def position = Geom::Point3d.new(0, 0, 0); end
  class Face
    def initialize(n) = (@n = n)
    def normal = @n
    def pushpull(d) = $calls << [:pushpull, d]
    def vertices = [Vertex.new]
    def position_material(m, pts, f) = ($calls << [:uv, pts.size])
  end
  class Entities
    attr_reader :items
    def initialize = (@items = [])
    def add_group = (g = Group.new; @items << g; g)
    def add_face(pts) = (f = Face.new(Geom::Vector3d.new(0, 0, -1)); @items << f; f)
    def grep(k) = [Face.new(Geom::Vector3d.new(0, 0, 1)), Face.new(Geom::Vector3d.new(1, 0, 0)), Face.new(Geom::Vector3d.new(0, 1, 0))].select { |x| x.is_a?(k) }
    def clear! = @items.clear
    def add_instance(d, _t) = (i = ComponentInstance.new(d); @items << i; i)
  end
  module Attr
    def set_attribute(d, k, v) = ((@attrs ||= {})[[d, k]] = v)
    def get_attribute(d, k) = (@attrs || {})[[d, k]]
  end
  class Group; include Attr; attr_accessor :name, :material; def entities = (@e ||= Entities.new); end
  class ComponentDefinition
    include Attr; attr_accessor :name, :description; attr_reader :instances
    def initialize(n) = (@name = n; @instances = [])
    def entities = (@e ||= Entities.new)
    def image? = false
    def count_instances = @instances.size
  end
  class ComponentInstance
    attr_accessor :name, :definition
    def initialize(d) = (@definition = d; @name = ''; d.instances << self)
    def make_unique = self
    include Attr
    def persistent_id = 42
    def transformation = Geom::Transformation.new
    def parent = Sketchup.active_model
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
    attr_reader :materials, :definitions, :selection
    def initialize = (@materials = Materials.new; @definitions = Definitions.new; @selection = Selection.new)
    def start_operation(*) = $calls << [:start]
    def commit_operation = $calls << [:commit]
    def abort_operation = $calls << [:abort]
    def place_component(d, _r) = ($placed = ComponentInstance.new(d))
    # the placing tool: pretend the user clicked straight away
    def select_tool(t) = ($placed = ComponentInstance.new(t.instance_variable_get(:@defn)) if t)
    def entities = (@ents ||= Object.new.tap { |e| def e.add_instance(d, _t) = ($added = Sketchup::ComponentInstance.new(d)) })
    def find_entity_by_persistent_id(_i) = $placed
    def active_path = nil
    def title = 'Test job'
    def path = ''
  end
end
module UI
  class HtmlDialog; STYLE_DIALOG = 1; end
  class Command
    attr_accessor :small_icon, :large_icon, :tooltip, :status_bar_text
    def initialize(_n, &_b); end
  end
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
  def self.savepanel(*) = '/tmp/tce-test-out.csv'
end
load File.expand_path('../src/tce_cabinets/main.rb', __dir__)
C = TCE::Cabinets
C.const_set(:VERSION, 'test') unless C.const_defined?(:VERSION)
data = { 'name' => 'Base 600', 'c' => { 'type' => 'base', 'W' => 600 },
         'mats' => { 'Egger H1145 Natural Bardolino Oak' => { 'hex' => 'c2a486', 'code' => 'H1145' }, 'Egger W1000 Premium White' => { 'hex' => 'fbfcf4', 'code' => 'W1000' } },
         'boxes' => [{ 'n' => 'Side / Gable', 'x' => 0, 'y' => 0, 'z' => 150, 'dx' => 18, 'dy' => 560, 'dz' => 720, 'm' => 'Egger H1145 Natural Bardolino Oak', 'grain' => 'z', 'l' => 720, 'w' => 560, 'th' => 18, 'e' => 'All round' },
                     { 'n' => 'Door', 'x' => 1.5, 'y' => -18, 'z' => 152.5, 'dx' => 597, 'dy' => 18, 'dz' => 715, 'm' => 'Egger W1000 Premium White', 'grain' => 'z', 'l' => 715, 'w' => 597, 'th' => 18, 'e' => 'All round' }] }
TCE::Cabinets.const_set(:TEX_DIR, File.expand_path('../build/textures', __dir__)) rescue nil
data['boxes'] << { 'n' => 'Drawer front', 'x' => 1.5, 'y' => -18, 'z' => 500, 'dx' => 597, 'dy' => 18, 'dz' => 139, 'm' => 'Egger W1000 Premium White', 'grain' => 'x', 'l' => 139, 'w' => 597, 'th' => 18, 'e' => 'All round', 'mv' => { 't' => 'drawer', 'id' => 'd0' } }
data['boxes'] << { 'n' => 'Drawer box side', 'x' => 20, 'y' => 2, 'z' => 520, 'dx' => 18, 'dy' => 450, 'dz' => 99, 'm' => 'Egger W1000 Premium White', 'grain' => 'y', 'l' => 450, 'w' => 99, 'th' => 18, 'e' => 'Top edge', 'mv' => { 't' => 'drawer', 'id' => 'd0' } }
data['boxes'][1]['mv'] = { 't' => 'door', 'hinge' => 'right' }
C.place(data)
movers = $placed.definition.entities.items.grep(Sketchup::ComponentInstance)
raise "movers #{movers.size}" unless movers.size == 2
dr = movers.find { |m| m.definition.name == 'TCE drawer' }
raise 'drawer parts' unless dr.definition.entities.items.size == 2
oc = dr.definition.get_attribute('dynamic_attributes', 'onclick')
puts "drawer onclick: #{oc}; door onclick: #{movers.find { |m| m.definition.name == 'TCE door' }.definition.get_attribute('dynamic_attributes', 'onclick')}"
d = $placed.definition
raise 'no cab attr' unless d.get_attribute('tce', 'cab')
raise 'parts not drawn' unless d.entities.items.size == 3
$sel = [$placed]
C.update(data.merge('name' => 'Base 600 b'))
raise 'update did not redraw' unless d.entities.items.size == 3
raise 'old doors not tidied' unless C.respond_to?(:tidy_movers)
C.update(data.merge('name' => 'Base 600 b', 'pid' => 42))
$sel = [$placed]
nc = { 'type' => 'base', 'W' => 500, 'ep' => 'left', 't' => 18 }
C.place(data.merge('c' => nc, 'side' => 'right'))
raise "right offset #{$tr.x * 25.4}" unless ($tr.x * 25.4 - 618).abs < 0.01 # 600 + 18 end panel on the new unit
$sel = [$placed]
C.place(data.merge('c' => nc, 'side' => 'left'))
raise "left offset #{$tr.x * 25.4}" unless ($tr.x * 25.4 + 500).abs < 0.01
list = C.all_cabinets
raise "export list #{list}" unless list.size == 3 && list.any? { |h| h[:name] == 'Base 600 b' }
C.save_export('csv' => "a,b\r\n", 'json' => '{}', 'cabinets' => 1, 'parts' => 2)
raise 'csv not written' unless File.exist?('/tmp/tce-test-out.csv') && File.exist?('/tmp/tce-test-out (cabinet job).json')
puts "ruby stub: ok (#{$calls.count { |c| c[0] == :uv }} textured faces, messages: #{$calls.select { |c| c[0] == :msg }.size})"
