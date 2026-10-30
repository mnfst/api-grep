use std::ffi::c_int;

unsafe extern "C" {
    pub safe fn abs(input: c_int) -> c_int;
    pub unsafe fn getpid() -> c_int;
}

fn main() -> Result<(), reqwest::Error> {
    let id = unsafe { getpid() };
    reqwest::blocking::get(format!("https://hc-ping.example-status.com/ping/{}", abs(id)))?;
    Ok(())
}
