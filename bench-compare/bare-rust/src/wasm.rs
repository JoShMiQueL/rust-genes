// Hand-rolled WASM exports for the bare-Rust variant (no wasm-bindgen).
// ABI: rg_run(id: u32, in_ptr: u32, in_len: u32) -> u64 packing
// (out_ptr << 32) | out_len; output bytes live in linear memory (leaked —
// fine for a benchmark page). JS writes input UTF-8 at rg_in_addr() and
// reads output through the memory slice.

pub const IN_ADDR: u32 = 1024;

#[no_mangle]
pub extern "C" fn rg_in_addr() -> u32 {
    IN_ADDR
}

#[no_mangle]
pub extern "C" fn rg_run(id: u32, in_ptr: u32, in_len: u32) -> u64 {
    let input = unsafe { std::slice::from_raw_parts(in_ptr as *const u8, in_len as usize) };
    let out = crate::run_workload(id, input);
    let len = out.len();
    let layout = unsafe { std::alloc::Layout::from_size_align_unchecked(len, 1) };
    let p = unsafe { std::alloc::alloc(layout) as *mut u8 };
    unsafe {
        std::ptr::copy_nonoverlapping(out.as_ptr(), p, len);
        std::mem::forget(out);
    }
    ((p as u64) << 32) | (len as u64)
}

#[cfg(target_arch = "wasm32")]
#[no_mangle]
pub extern "C" fn rg_mem_pages() -> u64 {
    (unsafe { std::arch::wasm32::memory_size(0) }) as u64
}

#[cfg(not(target_arch = "wasm32"))]
#[no_mangle]
pub extern "C" fn rg_mem_pages() -> u64 {
    0
}
