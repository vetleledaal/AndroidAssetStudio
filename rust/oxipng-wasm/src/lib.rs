use std::num::NonZeroU64;
use std::slice;
use std::sync::Mutex;

use oxipng::{Deflater, Options, StripChunks, ZopfliOptions};

static RESULT: Mutex<Vec<u8>> = Mutex::new(Vec::new());

#[unsafe(no_mangle)]
pub extern "C" fn oxipng_alloc(length: usize) -> *mut u8 {
    let mut bytes = Vec::<u8>::with_capacity(length);
    let pointer = bytes.as_mut_ptr();
    std::mem::forget(bytes);
    pointer
}

#[unsafe(no_mangle)]
pub extern "C" fn oxipng_free(pointer: *mut u8, length: usize) {
    if pointer.is_null() {
        return;
    }
    unsafe {
        drop(Vec::from_raw_parts(pointer, length, length));
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn oxipng_optimize(pointer: *const u8, length: usize) -> i32 {
    if pointer.is_null() {
        return -1;
    }

    let input = unsafe { slice::from_raw_parts(pointer, length) };
    let mut options = Options::max_compression();
    options.strip = StripChunks::Safe;
    options.fast_evaluation = true;
    options.deflater = Deflater::Zopfli(ZopfliOptions {
        iteration_count: NonZeroU64::new(10_000).unwrap(),
        iterations_without_improvement: NonZeroU64::new(1_000).unwrap(),
        ..ZopfliOptions::default()
    });

    match oxipng::optimize_from_memory(input, &options) {
        Ok(result) => {
            let result_length = result.len();
            let mut stored = RESULT.lock().unwrap_or_else(|error| error.into_inner());
            *stored = result;
            i32::try_from(result_length).unwrap_or(-1)
        }
        Err(_) => -1,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn oxipng_result_ptr() -> *const u8 {
    let stored = RESULT.lock().unwrap_or_else(|error| error.into_inner());
    stored.as_ptr()
}

#[unsafe(no_mangle)]
pub extern "C" fn oxipng_result_len() -> usize {
    let stored = RESULT.lock().unwrap_or_else(|error| error.into_inner());
    stored.len()
}

#[unsafe(no_mangle)]
pub extern "C" fn oxipng_free_result() {
    let mut stored = RESULT.lock().unwrap_or_else(|error| error.into_inner());
    stored.clear();
    stored.shrink_to_fit();
}
